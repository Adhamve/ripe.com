import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import { Button, ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { campaignLead, person } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { campaignCounts } from "@/lib/drafts/service";
import { AutoRefresh } from "../../people/auto-refresh";
import { enrollAction, writeDraftsAction } from "../drafts-actions";

export async function DraftsPanel({
  slug,
  campaignId,
  workspaceId,
  canEdit,
}: {
  slug: string;
  campaignId: string;
  workspaceId: string;
  canEdit: boolean;
}) {
  const counts = await campaignCounts(campaignId);
  const already = db.select({ id: campaignLead.personId }).from(campaignLead).where(eq(campaignLead.campaignId, campaignId));
  const [{ value: available }] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(person)
    .where(and(eq(person.workspaceId, workspaceId), notInArray(person.status, ["not_interested"]), isNull(person.unsubscribedAt), notInArray(person.id, already)));
  const hidden = (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="campaignId" value={campaignId} />
    </>
  );

  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="leads-h">
      <h2 id="leads-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
        Leads and messages
      </h2>
      <Panel className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <b className="tabular-nums">{counts.total}</b> {counts.total === 1 ? "lead" : "leads"} enrolled
          </span>
          <span>
            <b className="tabular-nums">{counts.pending}</b> {counts.pending === 1 ? "draft" : "drafts"} to review{counts.flagged ? ` (${counts.flagged} flagged)` : ""}
          </span>
          <span>
            <b className="tabular-nums">{counts.approved}</b> approved
          </span>
          {counts.failed ? <span className="text-danger">{counts.failed} couldn&apos;t be written</span> : null}
        </div>
        {counts.queued ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-hl-yellow-soft px-3 py-2 text-sm">
            <span>
              Writing drafts for <b>{counts.queued}</b> {counts.queued === 1 ? "lead" : "leads"} in the background. On the local model each lead takes a minute or two.
            </span>
            <AutoRefresh seconds={8} />
          </div>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {available > 0 ? (
              <form action={enrollAction}>
                {hidden}
                <Button type="submit" variant="secondary">
                  Enroll {available} {available === 1 ? "lead" : "leads"}
                </Button>
              </form>
            ) : null}
            {counts.total > 0 && aiEnabled() ? (
              <form action={writeDraftsAction}>
                {hidden}
                <Button type="submit">Write drafts</Button>
              </form>
            ) : null}
            {counts.pending + counts.approved + counts.rejected > 0 ? (
              <ButtonLink href={`/w/${slug}/campaigns/${campaignId}/review`} variant={counts.pending ? "primary" : "secondary"}>
                Review drafts{counts.pending ? ` (${counts.pending})` : ""}
              </ButtonLink>
            ) : null}
          </div>
        ) : null}
        <p className="text-[12.5px] text-muted">
          Drafts use only verified facts and your published playbook. Each is checked automatically for invented numbers, placeholders and banned phrases. Only approved drafts are ever sent.
        </p>
      </Panel>
    </section>
  );
}
