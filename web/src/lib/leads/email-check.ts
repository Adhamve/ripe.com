import "server-only";
import { resolveMx } from "node:dns/promises";

export type EmailStatus = "valid" | "no_mx" | "invalid" | "unchecked";

const EMAIL_RE = /^[^\s@"<>]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
const mxCache = new Map<string, Promise<boolean>>();

async function hasMx(domain: string) {
  try {
    const records = await Promise.race([
      resolveMx(domain),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000)),
    ]);
    // A "null MX" (exchange "" or ".") means the domain explicitly accepts no mail (RFC 7505).
    return records.some((r) => r.exchange && r.exchange !== ".");
  } catch {
    return false;
  }
}

/**
 * Free email check: the format is valid and the domain has mail servers (MX records).
 * It does not contact the mail server, so it can't tell whether the mailbox itself exists.
 */
export async function checkEmail(email: string | null | undefined): Promise<EmailStatus> {
  if (!email) return "unchecked";
  const e = email.trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return "invalid";
  const domain = e.split("@")[1];
  if (!mxCache.has(domain)) mxCache.set(domain, hasMx(domain));
  return (await mxCache.get(domain)) ? "valid" : "no_mx";
}
