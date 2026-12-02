import "server-only";
import nodemailer from "nodemailer";
import type { mailbox as mailboxTable } from "@/db/schema";
import { open, signToken } from "@/lib/secret-box";

export type Mailbox = typeof mailboxTable.$inferSelect;

export function appUrl() {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** The unsubscribe link for one sent email. Signed, so nobody can unsubscribe someone else by guessing. */
export function unsubscribeUrl(outreachId: string) {
  return `${appUrl()}/u/${signToken(outreachId)}`;
}

function transportFor(m: Mailbox) {
  return nodemailer.createTransport({
    host: m.smtpHost,
    port: m.smtpPort,
    secure: m.smtpSecure,
    auth: m.smtpUser ? { user: m.smtpUser, pass: m.smtpPassword ? open(m.smtpPassword) : "" } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // Never read files or URLs into a message: our content is plain text we wrote.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** Plain text first; the HTML part is the same words, so the email reads like one a person typed. */
export function compose(m: Mailbox, opts: { body: string; unsubscribe: string }) {
  const footer = `${m.postalAddress}\nDon't want these emails? Unsubscribe: ${opts.unsubscribe}`;
  const text = `${opts.body.trim()}\n\n--\n${footer}`;
  const paragraphs = opts.body
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#17181c">${paragraphs}<p style="margin:24px 0 0;font-size:12px;color:#6b6f76">${escapeHtml(m.postalAddress)}<br><a href="${escapeHtml(opts.unsubscribe)}" style="color:#6b6f76">Unsubscribe</a></p></div>`;
  return { text, html };
}

export async function sendEmail(
  m: Mailbox,
  opts: { to: string; subject: string; body: string; unsubscribe: string; inReplyTo?: string | null },
) {
  const { text, html } = compose(m, opts);
  const info = await transportFor(m).sendMail({
    from: { name: m.fromName, address: m.fromEmail },
    to: opts.to,
    replyTo: m.replyTo || undefined,
    subject: opts.subject,
    text,
    html,
    // One-click unsubscribe (RFC 8058), required by Gmail and Yahoo for bulk senders.
    list: { unsubscribe: { url: opts.unsubscribe.replace("/u/", "/api/unsubscribe/"), comment: "Unsubscribe" } },
    headers: { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    ...(opts.inReplyTo ? { inReplyTo: opts.inReplyTo, references: [opts.inReplyTo] } : {}),
  });
  return info.messageId as string;
}

/** Check the SMTP login, then send a short test email. Returns an error a person can act on, or null. */
export async function testMailbox(m: Mailbox, to: string) {
  try {
    const t = transportFor(m);
    await t.verify();
    await t.sendMail({
      from: { name: m.fromName, address: m.fromEmail },
      to,
      subject: "Test from your sales engine",
      text: `This mailbox is connected. Campaign emails will come from ${m.fromName} <${m.fromEmail}>.\n\n--\n${m.postalAddress}`,
    });
    return null;
  } catch (error) {
    return describeSmtpError(error);
  }
}

export function describeSmtpError(error: unknown) {
  const e = error as { code?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH" || e.responseCode === 535) return "The mail server rejected the username or password. For Gmail, use an app password.";
  if (e.code === "ECONNREFUSED") return "Couldn't connect to the mail server. Check the host and port.";
  if (e.code === "ETIMEDOUT" || e.code === "ESOCKET") return "The mail server didn't answer. Check the host, port and the secure setting.";
  if (e.code === "EENVELOPE") return `The mail server refused the address: ${e.message ?? ""}`.trim();
  return e.message ? `Sending failed: ${e.message}` : "Sending failed.";
}

/** Is it a good time to send from this mailbox? Business hours are weekdays 8:00 to 18:00 in its time zone. */
export function inSendWindow(m: Pick<Mailbox, "sendWindow" | "timezone">, now = new Date()) {
  if (m.sendWindow === "always") return true;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: m.timezone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return !["Sat", "Sun"].includes(weekday) && hour >= 8 && hour < 18;
}
