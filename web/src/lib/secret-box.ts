import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Keys are derived from BETTER_AUTH_SECRET, so there is one secret to manage.
// Rotating it makes stored SMTP passwords unreadable (re-enter them) and old unsubscribe links invalid.
function key(purpose: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

/** Encrypt a secret (AES-256-GCM). The result is safe to store. */
export function seal(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("seal"), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function open(sealed: string) {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unreadable secret.");
  const decipher = createDecipheriv("aes-256-gcm", key("seal"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** A tamper-proof token for a value, e.g. an unsubscribe link: "<value>.<signature>". */
export function signToken(value: string) {
  return `${value}.${createHmac("sha256", key("token")).update(value).digest("base64url").slice(0, 32)}`;
}

export function verifyToken(token: string) {
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const value = token.slice(0, dot);
  const expected = Buffer.from(signToken(value));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given) ? value : null;
}
