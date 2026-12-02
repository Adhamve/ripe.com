import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { listReplies } from "@/lib/inbox/service";
import { INTENTS, type Intent } from "@/lib/inbox/triage";
import { can } from "@/lib/permissions";
import { AutoRefresh } from "../people/auto-refresh";
import { ActionForm } from "../playbook/action-form";
import { handledAction, intentAction, sendAnswerAction } from "./actions";

export const metadata: Metadata = { title: "Inbox" };
export const instant = false; // depends on the signed-in user

// Hot replies first: interested and questions need an answer today.
const ORDER: Intent[] = ["interested", "question", "not_now", "wrong_person", "other", "not_interested", "unsubscribe", "out_of_office", "bounce"];

export default async function InboxPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ show?: string }> }) {
  const { slug } = await params;
  const { show } = await searchParams;
  const tab = show === "handled" ? "handled" : "open";
  const ctx = await getWorkspaceContext(slug);
  const canAnswer = can(ctx.role, { lead: ["update"] });
  const rows = await listReplies(ctx.workspace.id, tab);
  const rank = (i: string | null) => (i ? ORDER.indexOf(i as Intent) : -1);
  if (tab === "open") rows.sort((a, b) => rank(a.r.intent) - rank(b.r.intent) || +b.r.receivedAt - +a.r.receivedAt);
  const sorting = rows.some((x) => x.r.triage === "queued");
  const base = `/w/${slug}/inbox`;

  return (
    <>
      <PageHeader title="Inbox" note={<MarginNote>Every reply from every campaign, sorted by what they want.</MarginNote>} />
      <nav aria-label="Reply status" className="-mt-2 flex flex-wrap items-center gap-1">
        {(
          [
            ["open", "Needs you"],
            ["handled", "Handled"],
          ] as const
        ).map(([k, label]) => (
          <Link
            key={k}
            href={`${base}?show=${k}`}
            aria-current={tab === k ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-lg px-3 text-sm ${tab === k ? "bg-ink font-semibold text-white" : "font-medium text-ink-soft hover:bg-paper"}`}
          >
            {label}
          </Link>
        ))}
        <span className="ml-auto">
          <AutoRefresh seconds={sorting ? 8 : 30} />
        </span>
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          title={tab === "open" ? "No replies waiting" : "Nothing handled yet"}
          body="Replies appear here when a lead answers a campaign email. Connect IMAP on the mailbox in Settings so replies can be read."
        />
      ) : null}

      <ul className="flex flex-col gap-4">
        {rows.map(({ r, firstName, lastName, campaignName }) => {
          const intent = r.intent ? INTENTS[r.intent as Intent] : null;
          const name = [firstName, lastName].filter(Boolean).join(" ");
          const hidden = (
            <>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="replyId" value={r.id} />
            </>
          );
          return (
            <li key={r.id}>
              <Panel className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-col">
                    <Link href={`/w/${slug}/people/${r.personId}`} className="font-bold hover:underline">
                      {name} <span className="font-normal text-muted">&lt;{r.fromEmail}&gt;</span>
                    </Link>
                    <span className="text-[13px] text-muted">
                      {campaignName ? `${campaignName} · ` : ""}
                      {r.receivedAt.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </div>
                  {r.triage === "queued" ? (
                    <Mark color="yellow" tilt={0} className="text-[13px] font-bold">
                      Sorting…
                    </Mark>
                  ) : intent ? (
                    <Mark color={intent.color} tilt={0} className="text-[13px] font-bold">
                      {intent.label}
                    </Mark>
                  ) : null}
                </div>
                {r.intentReason && r.triage !== "queued" ? <p className="font-note text-[15px] text-ballpoint italic">{r.intentReason}</p> : null}

                <div className="rounded-lg bg-desk p-3">
                  {r.subject ? <p className="mb-1 text-sm font-semibold">{r.subject}</p> : null}
                  <p className="text-[14.5px] leading-relaxed whitespace-pre-line">{r.text}</p>
                </div>

                {r.sentReply ? (
                  <div className="rounded-lg border border-line p-3">
                    <p className="mb-1 text-[12px] font-semibold text-muted">You answered</p>
                    <p className="text-[14.5px] leading-relaxed whitespace-pre-line">{r.sentReply}</p>
                  </div>
                ) : null}

                {canAnswer && tab === "open" && r.intent !== "unsubscribe" && r.intent !== "bounce" ? (
                  <ActionForm action={sendAnswerAction} slug={slug} submitLabel="Send reply" pendingLabel="Sending…">
                    <input type="hidden" name="replyId" value={r.id} />
                    <label className="flex flex-col gap-1 text-[12px] font-semibold">
                      {r.draftReply ? "Drafted answer (edit before sending)" : "Your answer"}
                      <Textarea name="body" defaultValue={r.draftReply ?? ""} rows={Math.max(4, (r.draftReply ?? "").split("\n").length + 1)} className="font-sans text-[14.5px] font-normal leading-relaxed" />
                    </label>
                  </ActionForm>
                ) : null}

                {canAnswer ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <form action={handledAction}>
                      {hidden}
                      <input type="hidden" name="handled" value={tab === "open" ? "yes" : "no"} />
                      <Button type="submit" size="sm" variant="secondary">
                        {tab === "open" ? "Mark handled" : "Move back to Needs you"}
                      </Button>
                    </form>
                    <form action={intentAction} className="flex items-center gap-2">
                      {hidden}
                      <label className="sr-only" htmlFor={`intent-${r.id}`}>
                        Correct the intent
                      </label>
                      <Select id={`intent-${r.id}`} name="intent" defaultValue={r.intent ?? "other"} className="min-h-9 w-auto py-0 text-sm">
                        {Object.entries(INTENTS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </Select>
                      <Button type="submit" size="sm" variant="ghost">
                        Change
                      </Button>
                    </form>
                  </div>
                ) : null}
              </Panel>
            </li>
          );
        })}
      </ul>
    </>
  );
}
