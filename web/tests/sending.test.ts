import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { open, seal, signToken, verifyToken } from "@/lib/secret-box";
import { compose, inSendWindow } from "@/lib/sending/mailer";

// The secret box reads its key when called, so setting it here is early enough.
process.env.BETTER_AUTH_SECRET ??= "unit-test-secret-not-used-anywhere-else";

describe("secret box", () => {
  it("encrypts and decrypts, and every seal is different", () => {
    const a = seal("app-password-123");
    assert.notEqual(a, seal("app-password-123"));
    assert.ok(!a.includes("app-password-123"));
    assert.equal(open(a), "app-password-123");
  });
  it("refuses tampered ciphertext", () => {
    const parts = seal("secret").split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    assert.throws(() => open(parts.join(".")));
  });
  it("signs tokens and rejects forged ones", () => {
    const t = signToken("outreach-1");
    assert.equal(verifyToken(t), "outreach-1");
    assert.equal(verifyToken(t.replace("outreach-1", "outreach-2")), null);
    assert.equal(verifyToken("outreach-1.forged"), null);
    assert.equal(verifyToken("nodot"), null);
  });
});

describe("sending window", () => {
  const box = { sendWindow: "business", timezone: "America/Chicago" };
  it("sends on weekdays 8:00 to 18:00 in the mailbox's time zone", () => {
    assert.equal(inSendWindow(box, new Date("2026-12-02T15:00:00Z")), true); // Wed 09:00
    assert.equal(inSendWindow(box, new Date("2026-12-02T13:59:00Z")), false); // Wed 07:59
    assert.equal(inSendWindow(box, new Date("2026-12-03T00:00:00Z")), false); // Wed 18:00
    assert.equal(inSendWindow(box, new Date("2026-12-05T16:00:00Z")), false); // Sat
  });
  it("'always' ignores the clock", () => {
    assert.equal(inSendWindow({ ...box, sendWindow: "always" }, new Date("2026-12-05T03:00:00Z")), true);
  });
});

describe("email composition", () => {
  const m = { postalAddress: "1200 Main St, Plano, TX" } as Parameters<typeof compose>[0];
  it("adds the postal address and unsubscribe link to text and HTML", () => {
    const { text, html } = compose(m, { body: "Hola Ana,\n\nGracias.", unsubscribe: "https://app/u/tok" });
    assert.ok(text.endsWith("1200 Main St, Plano, TX\nDon't want these emails? Unsubscribe: https://app/u/tok"));
    assert.ok(html.includes("1200 Main St") && html.includes('href="https://app/u/tok"'));
  });
  it("escapes HTML in the message", () => {
    const { html } = compose(m, { body: "<script>alert(1)</script>", unsubscribe: "https://app/u/t" });
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;"));
  });
});
