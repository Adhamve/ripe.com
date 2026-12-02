import { eq } from "drizzle-orm";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { campaign as campaignTable, mailbox } from "@/db/schema";
import type { CampaignPlan } from "@/lib/campaigns/plan";
import { sendingCounts } from "@/lib/sending/campaigns";
import { dayMs } from "@/lib/sending/runner";
import { ActionForm } from "../../playbook/action-form";
import { launchCampaign, pauseCampaign } from "../sending-actions";

export async function SendingPanel({ slug, campaign: c, canApprove }: { slug: string; campaign: typeof campaignTable.$inferSelect; canApprove: boolean }) {
  const plan = c.plan as CampaignPlan;
  const [counts, boxes] = await Promise.all([
    sendingCounts(c.id),
    db.select({ id: mailbox.id, fromName: mailbox.fromName, fromEmail: mailbox.fromEmail, status: mailbox.status }).from(mailbox).where(eq(mailbox.workspaceId, c.workspaceId)),
  ]);
  const current = boxes.find((b) => b.id === c.mailboxId);
  const working = boxes.filter((b) => b.status === "ok");
  const fastDays = dayMs() < 86_400_000;

  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="send-h">
      <h2 id="send-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
        Sending
      </h2>
      <Panel className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <b className="tabular-nums">{counts.sent}</b> {counts.sent === 1 ? "email" : "emails"} sent <span className="text-muted">({counts.sentToday} in the last 24 hours, limit {plan.dailyEmails})</span>
          </span>
          <span>
            <b className="tabular-nums">{counts.callsDue}</b> {counts.callsDue === 1 ? "call" : "calls"} waiting
            {counts.callsDue ? (
              <>
                {" "}
                on{" "}
                <Link href={`/w/${slug}/today`} className="font-semibold text-ballpoint hover:underline">
                  Today
                </Link>
              </>
            ) : null}
          </span>
          <span>
            <b className="tabular-nums">{counts.running}</b> in sequence, <b className="tabular-nums">{counts.finished}</b> finished, <b className="tabular-nums">{counts.stopped}</b> stopped
          </span>
          {counts.failed ? <span className="text-danger">{counts.failed} failed to send</span> : null}
          {counts.skipped ? <span className="text-muted">{counts.skipped} {counts.skipped === 1 ? "step" : "steps"} skipped</span> : null}
        </div>

        {c.status === "active" ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-hl-blue/30 px-3 py-2 text-sm">
            <span>
              Sending from <b>{current ? `${current.fromName} <${current.fromEmail}>` : "no mailbox (calls only)"}</b>. Only approved drafts go out.
            </span>
            {canApprove ? (
              <form action={pauseCampaign} className="ml-auto">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="campaignId" value={c.id} />
                <Button type="submit" size="sm" variant="secondary">
                  Pause
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}

        {(c.status === "ready" || c.status === "paused") && canApprove ? (
          <ActionForm action={launchCampaign} slug={slug} submitLabel={c.status === "paused" ? "Resume sending" : "Start sending"} pendingLabel="Starting…">
            <input type="hidden" name="campaignId" value={c.id} />
            {plan.channels.email ? (
              working.length ? (
                <label className="flex max-w-md flex-col gap-1 text-sm font-semibold">
                  Send from
                  <Select name="mailboxId" defaultValue={current?.status === "ok" ? current.id : working[0].id}>
                    {working.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.fromName} &lt;{b.fromEmail}&gt;
                      </option>
                    ))}
                  </Select>
                </label>
              ) : (
                <p className="text-sm">
                  No working mailbox yet.{" "}
                  <Link href={`/w/${slug}/settings/mailboxes`} className="font-semibold text-ballpoint hover:underline">
                    Connect one in Settings
                  </Link>
                  .
                </p>
              )
            ) : null}
          </ActionForm>
        ) : null}

        {c.status === "draft" ? <p className="text-sm text-ink-soft">Approve the plan to start sending.</p> : null}

        <p className="text-[12.5px] text-muted">
          Each lead starts once its drafts are written. A step goes out on its day, inside the mailbox&apos;s sending hours and daily limits. A lead&apos;s
          sequence stops when they unsubscribe, book, or say no on a call. Every email has your postal address and an unsubscribe link.
          {fastDays ? ` Test mode: a sequence day lasts ${dayMs() / 1000} seconds.` : ""}
        </p>
      </Panel>
    </section>
  );
}
