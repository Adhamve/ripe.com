import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAutoReply, isBounce, referencedIds, stripQuoted } from "@/lib/inbox/parse";

describe("reading replies", () => {
  it("keeps only their words, in English and Spanish mail apps", () => {
    assert.equal(stripQuoted("Yes, Thursday works.\n\nOn Wed, Dec 2, 2026 at 9:00 AM Sam <sam@x.com> wrote:\n> Hi Ana"), "Yes, Thursday works.");
    assert.equal(stripQuoted("Sí, el jueves.\r\n\r\nEl mié, 2 dic 2026 a las 9:00, Sam <sam@x.com> escribió:\r\n> Hola"), "Sí, el jueves.");
    assert.equal(stripQuoted("Call me.\n-----Original Message-----\nFrom: Sam"), "Call me.");
    assert.equal(stripQuoted("Thanks\n--\nAna Lopez\n555-0101"), "Thanks");
    assert.equal(stripQuoted("Line one\n> quoted\nmore"), "Line one");
  });
  it("handles 'wrote:' wrapped over two lines", () => {
    assert.equal(stripQuoted("Sounds good\nOn Wed, Dec 2, 2026 at 9:00 AM Sam Kerr\n<sam@x.com> wrote:\n> Hi"), "Sounds good");
  });
  it("spots bounces by sender or subject", () => {
    assert.ok(isBounce("mailer-daemon@googlemail.com", "Delivery Status Notification (Failure)"));
    assert.ok(isBounce("postmaster@x.com", null));
    assert.ok(isBounce("someone@x.com", "Undeliverable: Your roof"));
    assert.ok(!isBounce("ana@x.com", "Re: Your roof"));
  });
  it("spots automatic replies by header or subject", () => {
    assert.ok(isAutoReply(new Map([["auto-submitted", "auto-replied"]]), "Re: hi"));
    assert.ok(!isAutoReply(new Map([["auto-submitted", "no"]]), "Re: hi"));
    assert.ok(isAutoReply({ precedence: "auto_reply" }, "Re: hi"));
    assert.ok(isAutoReply({}, "Out of Office: back Monday"));
    assert.ok(isAutoReply({}, "Respuesta automática: fuera de la oficina"));
    assert.ok(!isAutoReply({}, "Re: Inspección de techo"));
  });
  it("collects referenced message ids without brackets", () => {
    assert.deepEqual(referencedIds("<a@x>", ["<b@y>", "<a@x>"]), ["a@x", "b@y"]);
    assert.deepEqual(referencedIds(undefined, undefined), []);
  });
});
