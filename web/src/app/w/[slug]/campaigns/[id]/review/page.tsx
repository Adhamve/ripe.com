import { and, asc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { company, messageDraft, person } from "@/db/schema";
import { CHANNEL_LABEL, PURPOSE_LABEL, type CampaignPlan } from "@/lib/campaigns/plan";
import { getCampaign } from "@/lib/campaigns/service";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { ActionForm } from "../../../playbook/action-form";
import { approveAllClean, approveDraft, redoDraft, rejectDraft } from "../../drafts-actions";

export const metadata: Metadata = { title: "Review drafts" };
export const instant = false; // depends on the signed-in user

const TABS = [
  ["pending", "To review"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
] as const;

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { slug, id } = await params;
  const { show } = await searchParams;
  const tab = TABS.some(([k]) => k === show) ? (show as string) : "pending";
  const ctx = await getWorkspaceContext(slug);
  const c = await getCampaign(ctx.workspace.id, id);
  if (!c) notFound();
  const canApprove = can(ctx.role, { campaign: ["approve"] });
  const canEdit = can(ctx.role, { campaign: ["update"] });
  const plan = c.plan as CampaignPlan;
  const stepIds = plan.sequence.map((s) => s.id);
  const order = new Map(plan.sequence.map((s, i) => [s.id, i]));

  const drafts = stepIds.length
    ? await db
        .select({ draft: messageDraft, firstName: person.firstName, lastName: person.lastName, whyNow: person.whyNow, companyName: company.name })
        .from(messageDraft)
        .innerJoin(person, eq(messageDraft.personId, person.id))
        .leftJoin(company, eq(person.companyId, company.id))
        .where(and(eq(messageDraft.campaignId, c.id), eq(messageDraft.status, tab), inArray(messageDraft.stepId, stepIds)))
        .orderBy(asc(person.lastName), asc(messageDraft.createdAt))
    : [];
  drafts.sort((a, b) => a.draft.personId.localeCompare(b.draft.personId) || (order.get(a.draft.stepId) ?? 0) - (order.get(b.draft.stepId) ?? 0));
  const cleanPending = tab === "pending" ? drafts.filter((d) => d.draft.checks.length === 0).length : 0;
  const base = `/w/${slug}/campaigns/${c.id}/review`;
  const hidden = (draftId: string) => (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="campaignId" value={c.id} />
      <input type="hidden" name="draftId" value={draftId} />
    </>
  );

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/w/${slug}/campaigns/${c.id}`} className="text-sm font-semibold text-ballpoint hover:underline">
          ← {c.name}
        </Link>
        <PageHeader title="Review drafts" note={<MarginNote>Edit anything. Your edits teach the next drafts.</MarginNote>} />
      </div>

      <nav aria-label="Draft status" className="flex flex-wrap items-center gap-1">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            href={`${base}?show=${k}`}
            aria-current={tab === k ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-lg px-3 text-sm ${tab === k ? "bg-ink font-semibold text-white" : "font-medium text-ink-soft hover:bg-paper"}`}
          >
            {label}
          </Link>
        ))}
        {canApprove && cleanPending > 0 ? (
          <form action={approveAllClean} className="ml-auto">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="campaignId" value={c.id} />
            <Button type="submit" size="sm" variant="secondary">
              Approve the {cleanPending} with no flags
            </Button>
          </form>
        ) : null}
      </nav>

      {drafts.length === 0 ? (
        <EmptyState
          title={tab === "pending" ? "Nothing to review" : `No ${tab} drafts`}
          body={tab === "pending" ? "New drafts appear here as they're written. Enroll leads and choose Write drafts on the campaign page." : "Drafts you review show up here."}
        />
      ) : null}

      <ul className="flex flex-col gap-4">
        {drafts.map(({ draft: d, firstName, lastName, whyNow, companyName }) => {
          const step = plan.sequence.find((s) => s.id === d.stepId);
          const name = [firstName, lastName].filter(Boolean).join(" ");
          return (
            <li key={`${d.id}-${d.status}-${d.body.length}`}>
              <Panel className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-col">
                    <Link href={`/w/${slug}/people/${d.personId}`} className="font-semibold hover:underline">
                      {name}
                      {companyName ? <span className="font-normal text-muted"> · {companyName}</span> : null}
                    </Link>
                    {whyNow ? <span className="font-note text-[15px] text-ballpoint italic">{whyNow}</span> : null}
                  </div>
                  <span className="text-[13px] text-muted">
                    Day {step?.day ?? "?"} · {CHANNEL_LABEL[d.channel as keyof typeof CHANNEL_LABEL] ?? d.channel}
                    {step && d.channel !== "call" ? ` · ${PURPOSE_LABEL[step.purpose]}` : ""}
                    {d.autoApproved ? " · approved automatically" : ""}
                  </span>
                </div>
                {d.checks.length ? (
                  <ul className="flex flex-col gap-1">
                    {d.checks.map((x, i) => (
                      <li key={i} className={`rounded-md px-2.5 py-1.5 text-[13px] ${x.level === "blocker" ? "bg-danger-soft text-danger" : "bg-hl-orange/40"}`}>
                        {x.level === "blocker" ? "Must fix: " : "Check: "}
                        {x.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {tab === "pending" && canApprove ? (
                  <ActionForm action={approveDraft} slug={slug} submitLabel="Approve" pendingLabel="Checking…">
                    <input type="hidden" name="campaignId" value={c.id} />
                    <input type="hidden" name="draftId" value={d.id} />
                    {d.channel === "email" ? (
                      <label className="flex flex-col gap-1 text-[12px] font-semibold">
                        Subject
                        <Input name="subject" defaultValue={d.subject ?? ""} className="font-normal" />
                      </label>
                    ) : null}
                    <label className="flex flex-col gap-1 text-[12px] font-semibold">
                      {d.channel === "call" ? "Call brief" : "Message"}
                      <Textarea name="body" defaultValue={d.body} rows={Math.min(14, Math.max(5, d.body.split("\n").length + 2))} className="font-sans text-[14.5px] font-normal leading-relaxed" />
                    </label>
                  </ActionForm>
                ) : (
                  <div className="flex flex-col gap-1 rounded-lg bg-desk p-3">
                    {d.subject ? <p className="text-sm font-semibold">{d.subject}</p> : null}
                    <p className="text-[14.5px] leading-relaxed whitespace-pre-line">{d.body}</p>
                  </div>
                )}
                {tab === "pending" ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {canEdit ? (
                      <form action={redoDraft}>
                        {hidden(d.id)}
                        <Button type="submit" size="sm" variant="secondary">
                          Write it again
                        </Button>
                      </form>
                    ) : null}
                    {canApprove ? (
                      <form action={rejectDraft}>
                        {hidden(d.id)}
                        <Button type="submit" size="sm" variant="ghost">
                          Reject
                        </Button>
                      </form>
                    ) : null}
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
