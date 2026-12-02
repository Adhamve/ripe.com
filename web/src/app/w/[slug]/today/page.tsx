import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { CALL_OUTCOMES, CALL_OUTCOME_KEYS, callsLoggedSince, dueCalls } from "@/lib/sending/calls";
import { AutoRefresh } from "../people/auto-refresh";
import { logCallAction } from "./actions";

export const metadata: Metadata = { title: "Today" };
export const instant = false; // depends on the signed-in user

// Outcomes that end the lead's sequence get a stronger button.
const STRONG = new Set(["booked"]);

export default async function TodayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canLog = can(ctx.role, { lead: ["update"] });
  const calls = await dueCalls(ctx.workspace.id);
  const done = await callsLoggedSince(ctx.workspace.id, 24);

  return (
    <>
      <PageHeader title="Today" note={<MarginNote>Calls due now, oldest first. Log the outcome and the next one moves up.</MarginNote>} />
      <div className="-mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
        <span>
          <b className="tabular-nums">{calls.length}</b> {calls.length === 1 ? "call" : "calls"} to make
        </span>
        <span>
          <b className="tabular-nums">{done}</b> logged in the last 24 hours
        </span>
        <AutoRefresh seconds={30} />
      </div>

      {calls.length === 0 ? (
        <EmptyState title="No calls due" body="Calls appear here when a sending campaign reaches a call step for a lead with a phone number." />
      ) : null}

      <ol className="flex flex-col gap-4">
        {calls.map((c, i) => {
          const name = [c.firstName, c.lastName].filter(Boolean).join(" ");
          return (
            <li key={c.id}>
              <Panel className={`flex flex-col gap-3 p-4 ${i === 0 ? "ring-2 ring-hl-yellow" : ""}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-col">
                    <Link href={`/w/${slug}/people/${c.personId}`} className="text-lg font-bold hover:underline">
                      {name}
                      {c.companyName ? <span className="font-normal text-muted"> · {c.companyName}</span> : null}
                    </Link>
                    {c.whyNow ? <span className="font-note text-[15px] text-ballpoint italic">{c.whyNow}</span> : null}
                  </div>
                  <div className="flex flex-col items-end">
                    {c.phone ? (
                      <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="font-display text-xl font-extrabold tabular-nums text-ink hover:text-ballpoint">
                        {c.phone}
                      </a>
                    ) : null}
                    <span className="text-[13px] text-muted">
                      {c.campaignName}
                      {c.city ? ` · ${c.city}` : ""}
                    </span>
                  </div>
                </div>

                {c.brief ? (
                  <div className="rounded-lg bg-desk p-3">
                    <p className="mb-1 text-[12px] font-semibold text-muted">Call brief{c.briefStatus !== "approved" ? " (not approved yet)" : ""}</p>
                    <p className="text-[14.5px] leading-relaxed whitespace-pre-line">{c.brief}</p>
                  </div>
                ) : (
                  <p className="text-sm text-muted">No brief written for this call.</p>
                )}

                {canLog ? (
                  <form action={logCallAction} className="flex flex-col gap-2 border-t border-line pt-3">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="outreachId" value={c.id} />
                    <label className="flex flex-col gap-1 text-[12px] font-semibold">
                      Note (optional)
                      <Textarea name="note" rows={2} className="font-normal" placeholder="What they said, when to call back…" />
                    </label>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`Outcome for ${name}`}>
                      {CALL_OUTCOME_KEYS.map((k) => (
                        <Button key={k} type="submit" name="outcome" value={k} size="sm" variant={STRONG.has(k) ? "primary" : "secondary"}>
                          {CALL_OUTCOMES[k].label}
                        </Button>
                      ))}
                    </div>
                  </form>
                ) : null}
              </Panel>
            </li>
          );
        })}
      </ol>
    </>
  );
}
