import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, or, isNull, sql } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { db } from "@/db";
import { activity, campaignLead, mailbox, outreach, person, reply } from "@/db/schema";
import { open } from "@/lib/secret-box";
import { stopSequences } from "@/lib/sending/runner";
import { isAutoReply, isBounce, referencedIds, stripQuoted } from "./parse";

type Mailbox = typeof mailbox.$inferSelect;

const SYNC_EVERY_MS = 60_000;
const MAX_PER_SYNC = 200;

function clientFor(m: Mailbox) {
  const pass = m.imapPassword ? open(m.imapPassword) : m.smtpPassword ? open(m.smtpPassword) : "";
  return new ImapFlow({
    host: m.imapHost!,
    port: m.imapPort ?? (m.imapSecure ? 993 : 143),
    secure: m.imapSecure,
    auth: { user: m.imapUser || m.smtpUser || m.fromEmail, pass },
    logger: false,
    socketTimeout: 60_000,
  });
}

/** Try the IMAP login. Returns an error a person can act on, or null. */
export async function testImap(m: Mailbox) {
  const client = clientFor(m);
  try {
    await client.connect();
    await client.logout();
    return null;
  } catch (error) {
    const e = error as { authenticationFailed?: boolean; code?: string; message?: string };
    if (e.authenticationFailed) return "The mail server rejected the IMAP login. For Gmail, use an app password and turn IMAP on.";
    if (e.code === "ECONNREFUSED" || e.code === "ETIMEDOUT") return "Couldn't connect to the IMAP server. Check the host and port.";
    return `Couldn't read the mailbox: ${e.message ?? "unknown error"}`;
  }
}

/** Find the lead (and the email they answered) for an inbound message. */
async function matchLead(workspaceId: string, from: string, refs: string[]) {
  if (refs.length) {
    const [hit] = await db
      .select({ o: outreach })
      .from(outreach)
      .where(and(eq(outreach.workspaceId, workspaceId), inArray(outreach.messageId, refs.map((r) => `<${r}>`))))
      .limit(1);
    if (hit) return { personId: hit.o.personId, campaignId: hit.o.campaignId, outreachId: hit.o.id, campaignLeadId: hit.o.campaignLeadId };
  }
  // No thread headers (some apps drop them): match the sender to a lead we emailed.
  const [o] = await db
    .select({ o: outreach })
    .from(outreach)
    .innerJoin(person, eq(outreach.personId, person.id))
    .where(and(eq(outreach.workspaceId, workspaceId), eq(outreach.status, "sent"), sql`lower(${person.email}) = ${from.toLowerCase()}`))
    .orderBy(desc(outreach.doneAt))
    .limit(1);
  return o ? { personId: o.o.personId, campaignId: o.o.campaignId, outreachId: o.o.id, campaignLeadId: o.o.campaignLeadId } : null;
}

/** For a bounce, the failed recipient is in the report, not the From line. Find the lead by the email it bounced. */
async function matchBounce(workspaceId: string, raw: string, refs: string[]) {
  const ids = [...refs, ...(raw.match(/<[^<>\s]+@[^<>\s]+>/g) ?? []).map((x) => x.slice(1, -1))];
  if (!ids.length) return null;
  const [hit] = await db
    .select({ o: outreach })
    .from(outreach)
    .where(and(eq(outreach.workspaceId, workspaceId), inArray(outreach.messageId, ids.map((r) => `<${r}>`))))
    .limit(1);
  return hit ? { personId: hit.o.personId, campaignId: hit.o.campaignId, outreachId: hit.o.id, campaignLeadId: hit.o.campaignLeadId } : null;
}

/** Read new messages from one mailbox and store the ones from leads. Returns how many were stored. */
export async function syncMailbox(m: Mailbox) {
  const client = clientFor(m);
  let stored = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const status = client.mailbox && typeof client.mailbox === "object" ? client.mailbox : null;
      const validity = status ? String(status.uidValidity) : null;
      const fresh = !m.imapUidValidity || m.imapUidValidity !== validity;
      // First sync (or a rebuilt folder): only messages since the mailbox was connected.
      const range = fresh ? { since: m.createdAt } : { uid: `${m.imapLastUid + 1}:*` };
      let lastUid = fresh ? 0 : m.imapLastUid;
      let count = 0;
      for await (const msg of client.fetch(range, { uid: true, source: true }, { uid: true })) {
        if (msg.uid <= lastUid && !fresh) continue;
        lastUid = Math.max(lastUid, msg.uid);
        if (++count > MAX_PER_SYNC) break;
        if (!msg.source) continue;
        const raw = msg.source.toString("utf8");
        const mail = await simpleParser(msg.source);
        const from = mail.from?.value[0]?.address?.toLowerCase() ?? "";
        if (!from || from === m.fromEmail.toLowerCase()) continue;
        const refs = referencedIds(mail.inReplyTo, mail.references);
        const bounce = isBounce(from, mail.subject);
        const match = bounce ? await matchBounce(m.workspaceId, raw, refs) : await matchLead(m.workspaceId, from, refs);
        if (!match) continue; // not about one of our campaigns
        const auto = !bounce && isAutoReply(mail.headers as Map<string, unknown>, mail.subject);
        const [row] = await db
          .insert(reply)
          .values({
            workspaceId: m.workspaceId,
            mailboxId: m.id,
            personId: match.personId,
            campaignId: match.campaignId,
            outreachId: match.outreachId,
            messageId: mail.messageId ?? `uid-${m.id}-${msg.uid}`,
            fromEmail: from,
            fromName: mail.from?.value[0]?.name || null,
            subject: mail.subject ?? null,
            text: (bounce ? (mail.text ?? "").slice(0, 2000) : stripQuoted(mail.text ?? "")) || "(no text)",
            receivedAt: mail.date ?? new Date(),
            // Bounces and auto-replies are known without AI.
            intent: bounce ? "bounce" : auto ? "out_of_office" : null,
            intentReason: bounce ? "Delivery failure notice." : auto ? "Marked as an automatic reply." : null,
            triage: bounce || auto ? "done" : "queued",
            status: bounce || auto ? "handled" : "open",
          })
          .onConflictDoNothing()
          .returning();
        if (!row) continue;
        stored++;
        await onArrival(row, match.campaignLeadId);
      }
      await db.update(mailbox).set({ imapLastUid: lastUid, imapUidValidity: validity, imapError: null, lastSyncedAt: new Date() }).where(eq(mailbox.id, m.id));
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (error) {
    await db
      .update(mailbox)
      .set({ imapError: (error as Error).message ?? "Couldn't read the mailbox.", lastSyncedAt: new Date() })
      .where(eq(mailbox.id, m.id));
    try {
      await client.logout();
    } catch {
      // already closed
    }
  }
  return stored;
}

/**
 * What happens the moment a reply lands, before any AI: a person wrote back, so automatic follow-ups stop.
 * An out-of-office doesn't count as a reply. A bounce marks the address as bad.
 */
async function onArrival(r: typeof reply.$inferSelect, campaignLeadId: string) {
  if (r.intent === "out_of_office") return;
  if (r.intent === "bounce") {
    await db.update(person).set({ emailStatus: "invalid" }).where(eq(person.id, r.personId));
    await db.update(campaignLead).set({ sequenceStatus: "stopped", stopReason: "bounced" }).where(and(eq(campaignLead.id, campaignLeadId), inArray(campaignLead.sequenceStatus, ["active", "not_started"])));
  } else {
    await stopSequences(r.personId, "replied");
  }
  await db.insert(activity).values({
    workspaceId: r.workspaceId,
    personId: r.personId,
    type: "email",
    outcome: r.intent === "bounce" ? "bounced" : "replied",
    body: r.intent === "bounce" ? "The email bounced." : r.text.slice(0, 500),
    metadata: { replyId: r.id, campaignId: r.campaignId, subject: r.subject },
  });
}

/** Sync every mailbox that reads replies and hasn't synced in the last minute. */
export async function syncDueMailboxes() {
  const cutoff = new Date(Date.now() - SYNC_EVERY_MS);
  const boxes = await db
    .select()
    .from(mailbox)
    .where(and(isNotNull(mailbox.imapHost), eq(mailbox.status, "ok"), or(isNull(mailbox.lastSyncedAt), lt(mailbox.lastSyncedAt, cutoff))));
  let stored = 0;
  for (const m of boxes) stored += await syncMailbox(m);
  return stored;
}

const state = globalThis as unknown as { inboxSync?: Promise<number> };

/** Sync due mailboxes unless a sync is already running in this process. */
export function kickInbox() {
  if (state.inboxSync) return state.inboxSync;
  state.inboxSync = syncDueMailboxes().finally(() => {
    state.inboxSync = undefined;
  });
  return state.inboxSync;
}
