import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { listMailboxes, TIMEZONES } from "@/lib/sending/mailboxes";
import { ActionForm } from "../../playbook/action-form";
import { addMailbox, addTestMailbox, removeMailbox, retestMailbox } from "./actions";
import { MailboxPresets } from "./presets";

export const metadata: Metadata = { title: "Mailboxes" };
export const instant = false; // depends on the signed-in user

const STATUS = {
  ok: { label: "Working", color: "green" },
  error: { label: "Not working", color: "pink" },
  untested: { label: "Not tested", color: "gray" },
} as const;

export default async function MailboxesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canManage = can(ctx.role, { workspace: ["update"] });
  const boxes = await listMailboxes(ctx.workspace.id);
  const dev = process.env.NODE_ENV !== "production";

  return (
    <>
      <PageHeader title="Mailboxes" note={<MarginNote>Campaign emails go out from these.</MarginNote>} />
      <p className="-mt-3 max-w-[66ch] text-[15px] text-ink-soft">
        Connect the mailbox your emails should come from. Use a real person&apos;s address on a domain you own, and keep the daily limit low for a new
        mailbox (20 to 30 a day) so it builds a good reputation.
      </p>

      {boxes.length === 0 ? <EmptyState title="No mailbox yet" body="Campaigns can't send email until one is connected and its test passes." /> : null}

      <ul className="flex flex-col gap-3">
        {boxes.map((m) => {
          const st = STATUS[m.status as keyof typeof STATUS] ?? STATUS.untested;
          return (
            <li key={m.id}>
              <Panel className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="font-bold">
                      {m.fromName} <span className="font-normal text-muted">&lt;{m.fromEmail}&gt;</span>
                    </span>
                    <span className="text-[13px] text-muted">
                      {m.smtpHost}:{m.smtpPort} · up to {m.dailyLimit} a day · {m.sendWindow === "always" ? "any time" : `weekdays 8:00 to 18:00, ${m.timezone.replace("_", " ")}`}
                    </span>
                  </div>
                  <Mark color={st.color} tilt={0} className="text-[13px] font-bold">
                    {st.label}
                  </Mark>
                </div>
                {m.lastError ? <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-[13px] text-danger">{m.lastError}</p> : null}
                <p className="text-[13px] text-ink-soft">
                  {m.readsReplies
                    ? m.imapError
                      ? null
                      : `Reads replies from ${m.imapHost}${m.lastSyncedAt ? `, last checked ${m.lastSyncedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}.`
                    : "Doesn't read replies. Add IMAP settings to see replies in the Inbox."}
                </p>
                {m.imapError ? <p className="rounded-md bg-hl-orange/40 px-2.5 py-1.5 text-[13px]">Reading replies: {m.imapError}</p> : null}
                {canManage ? (
                  <div className="flex flex-wrap items-start gap-2 border-t border-line pt-3">
                    <ActionForm action={retestMailbox} slug={slug} submitLabel="Send a test email" pendingLabel="Testing…" variant="secondary">
                      <input type="hidden" name="mailboxId" value={m.id} />
                    </ActionForm>
                    <form action={removeMailbox}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="mailboxId" value={m.id} />
                      <Button type="submit" variant="ghost">
                        Remove
                      </Button>
                    </form>
                  </div>
                ) : null}
              </Panel>
            </li>
          );
        })}
      </ul>

      {canManage ? (
        <Panel className="flex flex-col gap-4 p-5">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Connect a mailbox</h2>
          {dev ? (
            <div className="flex flex-col gap-2 rounded-lg bg-hl-blue/30 p-3 text-sm">
              <p>
                <b>Testing?</b> Add the local test mailbox. It catches every email so nothing reaches a real inbox. See what arrives at{" "}
                <a className="font-semibold text-ballpoint underline" href="http://localhost:8025" target="_blank" rel="noreferrer">
                  localhost:8025
                </a>
                .
              </p>
              <ActionForm action={addTestMailbox} slug={slug} submitLabel="Add the local test mailbox" pendingLabel="Connecting…" variant="secondary" />
            </div>
          ) : null}
          <ActionForm action={addMailbox} slug={slug} submitLabel="Connect and send a test" pendingLabel="Connecting…">
            <MailboxPresets />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Sender name" htmlFor="fromName" hint="A real person gets more replies than a brand.">
                <Input id="fromName" name="fromName" placeholder="Sam Kerr" required />
              </Field>
              <Field label="From address" htmlFor="fromEmail">
                <Input id="fromEmail" name="fromEmail" type="email" placeholder="sam@summitroofing.com" required />
              </Field>
              <Field label="SMTP host" htmlFor="smtpHost" hint="Gmail and Google Workspace: smtp.gmail.com. Outlook: smtp.office365.com.">
                <Input id="smtpHost" name="smtpHost" placeholder="smtp.gmail.com" required />
              </Field>
              <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                <Field label="Port" htmlFor="smtpPort" hint="465 with secure on, or 587.">
                  <Input id="smtpPort" name="smtpPort" type="number" defaultValue={465} required />
                </Field>
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input id="smtpSecureBox" type="checkbox" name="smtpSecure" defaultChecked className="size-4 accent-ballpoint" /> Secure (SSL)
                </label>
              </div>
              <Field label="Username" htmlFor="smtpUser" hint="Usually the full email address.">
                <Input id="smtpUser" name="smtpUser" autoComplete="off" />
              </Field>
              <Field label="Password" htmlFor="smtpPassword" hint="For Gmail, an app password. Stored encrypted.">
                <Input id="smtpPassword" name="smtpPassword" type="password" autoComplete="new-password" />
              </Field>
              <Field label="Reply-to (optional)" htmlFor="replyTo">
                <Input id="replyTo" name="replyTo" type="email" />
              </Field>
              <Field label="Daily limit" htmlFor="dailyLimit" hint="Emails per 24 hours from this mailbox, across all campaigns.">
                <Input id="dailyLimit" name="dailyLimit" type="number" min={1} max={500} defaultValue={30} required />
              </Field>
              <Field label="Time zone" htmlFor="timezone">
                <Select id="timezone" name="timezone" defaultValue="America/Chicago">
                  {TIMEZONES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace("_", " ")}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="When to send" htmlFor="sendWindow">
                <Select id="sendWindow" name="sendWindow" defaultValue="business">
                  <option value="business">Weekdays, 8:00 to 18:00 (recommended)</option>
                  <option value="always">Any time</option>
                </Select>
              </Field>
            </div>
            <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
              <legend className="px-1 text-sm font-semibold">Read replies (IMAP, recommended)</legend>
              <p className="text-[13px] text-muted">Replies show up in the Inbox, sorted by intent, and stop the follow-ups. Gmail: imap.gmail.com, port 993. The login is the same as above unless you fill it in here.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="IMAP host" htmlFor="imapHost">
                  <Input id="imapHost" name="imapHost" placeholder="imap.gmail.com" />
                </Field>
                <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                  <Field label="Port" htmlFor="imapPort">
                    <Input id="imapPort" name="imapPort" type="number" defaultValue={993} />
                  </Field>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input id="imapSecureBox" type="checkbox" name="imapSecure" defaultChecked className="size-4 accent-ballpoint" /> Secure (SSL)
                  </label>
                </div>
                <Field label="IMAP username (optional)" htmlFor="imapUser">
                  <Input id="imapUser" name="imapUser" autoComplete="off" />
                </Field>
                <Field label="IMAP password (optional)" htmlFor="imapPassword">
                  <Input id="imapPassword" name="imapPassword" type="password" autoComplete="new-password" />
                </Field>
              </div>
            </fieldset>
            <Field label="Postal address" htmlFor="postalAddress" hint="Shown at the bottom of every email, with an unsubscribe link. Required by law (CAN-SPAM).">
              <Textarea id="postalAddress" name="postalAddress" rows={2} placeholder="Summit Roofing, 1200 Main St, Plano, TX 75023" required />
            </Field>
          </ActionForm>
        </Panel>
      ) : null}
    </>
  );
}
