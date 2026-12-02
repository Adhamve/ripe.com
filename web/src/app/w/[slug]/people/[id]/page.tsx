import { and, asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { Avatar, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { activity, company, deal, fact, person, pipelineStage, user } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext } from "@/lib/dal";
import { STATUS_INFO } from "@/lib/lead-status";
import { can } from "@/lib/permissions";
import { StatusSelect } from "../../board/status-select";
import { addNote, addToPipeline, moveDeal, researchLeads } from "../actions";
import { AutoRefresh } from "../auto-refresh";

export const metadata: Metadata = { title: "Lead" };
export const instant = false; // depends on the signed-in user

function when(d: Date) {
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function describe(a: { type: string; outcome: string | null; body: string | null; metadata: Record<string, unknown> | null }) {
  if (a.body) return a.body;
  if (a.type === "status_change" && a.outcome && a.outcome in STATUS_INFO) {
    return `Status set to ${STATUS_INFO[a.outcome as keyof typeof STATUS_INFO].label}${a.metadata?.via === "api" ? " (API)" : ""}.`;
  }
  return a.outcome ?? a.type;
}

export default async function LeadPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await getWorkspaceContext(slug);
  const [row] = await db
    .select({ person, company, ownerName: user.name })
    .from(person)
    .leftJoin(company, eq(person.companyId, company.id))
    .leftJoin(user, eq(person.ownerId, user.id))
    .where(and(eq(person.id, id), eq(person.workspaceId, ctx.workspace.id)))
    .limit(1);
  if (!row) notFound();
  const p = row.person;
  const canUpdate = can(ctx.role, { lead: ["update"] });

  const [facts, timeline, deals, stages] = await Promise.all([
    db.select().from(fact).where(eq(fact.personId, p.id)).orderBy(asc(fact.status), asc(fact.createdAt)),
    db
      .select({ id: activity.id, type: activity.type, outcome: activity.outcome, body: activity.body, metadata: activity.metadata, occurredAt: activity.occurredAt, actor: user.name })
      .from(activity)
      .leftJoin(user, eq(activity.actorId, user.id))
      .where(eq(activity.personId, p.id))
      .orderBy(desc(activity.occurredAt))
      .limit(50),
    db.select().from(deal).where(eq(deal.personId, p.id)).limit(1),
    db.select().from(pipelineStage).where(eq(pipelineStage.workspaceId, ctx.workspace.id)).orderBy(asc(pipelineStage.position)),
  ]);
  const d = deals[0];
  const name = [p.firstName, p.lastName].filter(Boolean).join(" ");
  const researching = p.researchStatus === "queued" || p.researchStatus === "running";
  const sourced = facts.filter((f) => f.status !== "inferred");
  const inferred = facts.filter((f) => f.status === "inferred");

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/w/${slug}/people`} className="text-sm font-semibold text-ballpoint hover:underline">
          ← People
        </Link>
        <PageHeader
          title={name}
          note={
            p.whyNow ? <MarginNote>{p.whyNow}</MarginNote> : <span className="text-[15px] text-muted">No reason to reach out found yet.</span>
          }
          actions={<StatusSelect slug={slug} personId={p.id} status={p.status} name={name} disabled={!canUpdate} tilt={-1} />}
        />
      </div>

      {researching ? (
        <Panel className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span>Researching this lead in the background…</span>
          <AutoRefresh seconds={6} />
        </Panel>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2">
            {[
              ["Company", row.company?.name],
              ["Website", row.company?.domain],
              ["Title", p.title],
              ["Email", p.email ? `${p.email}${p.emailStatus === "valid" ? " · deliverable" : p.emailStatus === "unchecked" ? "" : " · may bounce"}` : null],
              ["Phone", p.phone],
              ["Address", [p.street, p.city, p.region].filter(Boolean).join(", ") || null],
              ["Owner", row.ownerName],
              ["Source", p.source],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col">
                <span className="text-xs font-bold tracking-[0.08em] text-muted uppercase">{label}</span>
                <span className="text-[15px] break-words">{value || "—"}</span>
              </div>
            ))}
          </Panel>

          <section className="flex flex-col gap-2.5" aria-labelledby="facts-h">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="facts-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
                What we know
              </h2>
              {canUpdate && aiEnabled() && !researching && p.kind === "business_contact" ? (
                <form action={researchLeads}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="ids" value={p.id} />
                  <Button type="submit" size="sm" variant="secondary">
                    {p.researchStatus === "done" ? "Research again" : "Research this lead"}
                  </Button>
                </form>
              ) : null}
            </div>
            <Panel>
              {p.researchStatus === "failed" ? <p className="border-b border-desk px-4 py-3 text-sm text-danger">{p.researchError}</p> : null}
              {p.fitScore != null ? (
                <div className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3">
                  <span className="font-display text-2xl font-extrabold tabular-nums">{p.fitScore}</span>
                  <span className="text-sm text-ink-soft">fit · {p.fitReason ?? "Scored against your ideal customer."}</span>
                </div>
              ) : null}
              {facts.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-soft">
                  {p.kind === "business_contact"
                    ? "Nothing yet. Research reads the company's website and keeps only facts whose quotes it can find on the page."
                    : "Homeowner research (property records, storm reports) arrives once the data sources are chosen."}
                </p>
              ) : null}
              <ul>
                {[...sourced, ...inferred].map((f) => (
                  <li key={f.id} className="flex flex-col gap-1 border-b border-desk px-4 py-3 last:border-b-0">
                    <span className="text-[15px]">{f.statement}</span>
                    <span className="flex flex-wrap items-center gap-2 text-[12px]">
                      {f.status === "inferred" ? (
                        <span className="rounded-full bg-hl-orange/60 px-2 py-0.5 font-semibold">Inferred · not used in messages</span>
                      ) : (
                        <span className="rounded-full bg-ballpoint-soft px-2 py-0.5 font-semibold text-ballpoint">Quote checked on the page</span>
                      )}
                      {f.sourceUrl ? (
                        <a href={f.sourceUrl} target="_blank" rel="noreferrer" className="text-muted hover:underline">
                          {f.sourceLabel}
                        </a>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-2.5" aria-labelledby="deal-h">
            <h2 id="deal-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Pipeline
            </h2>
            <Panel className="flex flex-wrap items-center gap-3 p-4">
              {d ? (
                canUpdate ? (
                  <form action={moveDeal} className="flex flex-wrap items-center gap-2" key={d.stageKey}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="dealId" value={d.id} />
                    <label htmlFor="stage" className="text-sm font-semibold">
                      Stage
                    </label>
                    <select id="stage" name="stageKey" defaultValue={d.stageKey} className="min-h-10 rounded-[10px] border border-line-strong bg-paper px-2 text-sm">
                      {stages.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <Button type="submit" size="sm" variant="secondary">
                      Move
                    </Button>
                  </form>
                ) : (
                  <span className="text-sm">Stage: {stages.find((s) => s.key === d.stageKey)?.label}</span>
                )
              ) : canUpdate ? (
                <form action={addToPipeline}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="personId" value={p.id} />
                  <Button type="submit" size="sm">
                    Add to pipeline
                  </Button>
                </form>
              ) : (
                <span className="text-sm text-muted">Not in the pipeline.</span>
              )}
              <Link href={`/w/${slug}/pipeline`} className="text-sm font-semibold text-ballpoint hover:underline">
                Open the pipeline
              </Link>
            </Panel>
          </section>

          <section className="flex flex-col gap-2.5" aria-labelledby="tl-h">
            <h2 id="tl-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Timeline
            </h2>
            <Panel>
              {canUpdate ? (
                <form action={addNote} className="flex flex-col gap-2 border-b border-line p-4">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="personId" value={p.id} />
                  <Label htmlFor="body" className="sr-only">
                    Add a note
                  </Label>
                  <Textarea id="body" name="body" rows={2} placeholder="Add a note for the team" required />
                  <div>
                    <Button type="submit" size="sm">
                      Add note
                    </Button>
                  </div>
                </form>
              ) : null}
              {timeline.length === 0 ? <p className="px-4 py-4 text-sm text-muted">Nothing has happened yet.</p> : null}
              <ol>
                {timeline.map((a) => (
                  <li key={a.id} className="flex gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                    <Avatar name={a.actor ?? "AI"} size={26} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[14px]">{describe(a)}</span>
                      <span className="text-[12px] text-muted">
                        {a.actor ?? "Research"} · {when(a.occurredAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </section>
          {p.status === "booked" ? (
            <Mark color="green" className="self-start font-bold">
              Booked
            </Mark>
          ) : null}
        </div>
      </div>
    </>
  );
}
