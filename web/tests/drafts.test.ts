import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkDraft, overlap } from "@/lib/drafts/checks";
import { cleanBody } from "@/lib/drafts/writer";

const base = { channel: "email", subject: "Your roof", banned: ["act now"], context: "Hail 1.5 inches on Nov 21. Roof is 19 years old. 70% of claims approved." };
const levels = (body: string, extra: Partial<Parameters<typeof checkDraft>[0]> = {}) => checkDraft({ ...base, body, ...extra }).map((c) => `${c.level}: ${c.message}`);

describe("draft checks", () => {
  it("passes a clean draft that only uses numbers from the sources", () => {
    assert.deepEqual(levels("Hi Ana, hail of 1.5 inches hit on Nov 21 and your roof is 19 years old. About 70% of claims get approved."), []);
  });
  it("blocks placeholders in any common form", () => {
    for (const body of ["Hi [Name], hello", "Hola [Tu Nombre]", "Hi {{first_name}}", "Signed <SENDER NAME>", "Price TBD"]) {
      assert.ok(levels(body).some((l) => l.startsWith("blocker") && l.includes("placeholder")), body);
    }
  });
  it("blocks banned phrases regardless of case", () => {
    assert.ok(levels("Please ACT NOW to get a slot.").some((l) => l.includes('"act now"')));
  });
  it("blocks garbled model output", () => {
    assert.ok(levels('Hi Ana.\nfactIndexes: [1, 2]').some((l) => l.includes("garbled")));
    assert.ok(levels("Hi Ana <tool_call>").some((l) => l.includes("garbled")));
  });
  it("warns about numbers that appear in no source, once each", () => {
    const out = levels("We saved 45% for 300 homes, 45% again.");
    assert.equal(out.filter((l) => l.includes('"45%"')).length, 1);
    assert.ok(out.some((l) => l.includes('"300"')));
  });
  it("ignores small counts like 'two' or day numbers under 10", () => {
    assert.deepEqual(levels("We can come by in 2 days, 20 minutes at most.", { context: base.context + " 20 minutes" }), []);
  });
  it("warns on long cold emails and long LinkedIn notes", () => {
    assert.ok(levels(Array(180).fill("word").join(" ")).some((l) => l.includes("Long for a cold email")));
    assert.ok(levels("x".repeat(320), { channel: "linkedin_message", subject: null }).some((l) => l.includes("300 characters")));
  });
  it("warns when the address may bounce", () => {
    assert.ok(levels("Hi Ana.", { emailStatus: "no_mx" }).some((l) => l.includes("bounce")));
  });
  it("flags a follow-up that repeats an earlier email", () => {
    const first = "Hola Ana, granizo de 1.5 pulgadas el 21 de noviembre, su techo tiene 19 años, inspección gratuita.";
    const out = levels(first.replace("Hola", "Hola de nuevo"), { earlier: [{ label: "day 0", body: first }] });
    assert.ok(out.some((l) => l.includes("nearly the same")));
  });
  it("overlap is 1 for identical text and low for different text", () => {
    assert.equal(overlap("a b c", "a b c"), 1);
    assert.ok(overlap("roof hail inspection free", "pricing contract invoice terms") < 0.3);
    assert.equal(overlap("", "a"), 0);
  });
});

describe("cleanBody", () => {
  it("cuts leaked answer fields and everything after them", () => {
    assert.equal(cleanBody("Hola Ana,\n\nGracias.\n\nfactIndexes: [1, 2]\nSender: X"), "Hola Ana,\n\nGracias.");
    assert.equal(cleanBody("Hi\n<tool_call>junk"), "Hi");
  });
  it("leaves normal text alone", () => {
    assert.equal(cleanBody("  Hi Ana,\nSee you.  "), "Hi Ana,\nSee you.");
  });
});
