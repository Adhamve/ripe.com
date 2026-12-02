import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planFromPlaybook } from "@/lib/campaigns/defaults";
import { buildMap, diffMaps } from "@/lib/campaigns/map";
import { CampaignPlanSchema, defaultSequence, diffPlans, normalizePlan, type CampaignPlan } from "@/lib/campaigns/plan";
import { sameJson, stableStringify } from "@/lib/stable-json";

const plan = (over: Partial<CampaignPlan> = {}): CampaignPlan =>
  normalizePlan({
    goal: "Book 12 inspections",
    offering: "Free inspection",
    audience: { kind: "homeowners", segments: ["Plano"], regions: ["TX"], titles: [], size: "", exclusions: [] },
    leadSource: "import",
    research: "standard",
    channels: { email: true, phone: true, linkedin: false },
    language: "Spanish",
    approval: "every",
    replies: "draft",
    crm: "builtin",
    targetLeads: 100,
    meetingGoal: 12,
    dailyEmails: 50,
    sequence: defaultSequence({ email: true, phone: true, linkedin: false }, "homeowners"),
    ...over,
  });

describe("campaign plan", () => {
  it("default sequence is email-first with calls between emails", () => {
    const s = defaultSequence({ email: true, phone: true, linkedin: false }, "homeowners");
    assert.deepEqual(s.map((x) => `${x.id}@${x.day}`), ["e1@0", "c1@1", "e2@3", "c2@5", "e3@7", "e4@12"]);
  });
  it("never uses LinkedIn for homeowners, even when switched on", () => {
    const p = plan({ channels: { email: true, phone: false, linkedin: true }, sequence: defaultSequence({ email: true, phone: false, linkedin: true }, "businesses") });
    assert.equal(p.channels.linkedin, false);
    assert.ok(p.sequence.every((s) => !s.channel.startsWith("linkedin")));
  });
  it("drops steps on channels that are off and makes ids unique", () => {
    const p = plan({
      channels: { email: true, phone: false, linkedin: false },
      sequence: [
        { id: "e1", channel: "email", day: 0, purpose: "opener", branch: "always" },
        { id: "e1", channel: "email", day: 3, purpose: "value", branch: "always" },
        { id: "c1", channel: "call", day: 1, purpose: "call", branch: "always" },
      ],
    });
    assert.equal(p.sequence.length, 2);
    assert.equal(new Set(p.sequence.map((s) => s.id)).size, 2);
  });
  it("cleans duplicate and empty audience entries", () => {
    const p = plan({ audience: { kind: "homeowners", segments: [" Plano ", "Plano", ""], regions: [], titles: [], size: "", exclusions: [] } });
    assert.deepEqual(p.audience.segments, ["Plano"]);
  });
  it("describes changes in words and finds none for the same plan", () => {
    const a = plan();
    assert.deepEqual(diffPlans(a, plan()), []);
    const b = plan({ approval: "auto", dailyEmails: 30, sequence: a.sequence.filter((s) => s.id !== "e4") });
    const lines = diffPlans(a, b);
    assert.ok(lines.some((l) => l.startsWith("Approval:")));
    assert.ok(lines.includes("Emails per day: 30"));
    assert.ok(lines.some((l) => l.startsWith("Removed Email on day 12")));
  });
  it("passes its own schema", () => {
    assert.ok(CampaignPlanSchema.safeParse(plan()).success);
  });
  it("draws a map with every step and marks what changed", () => {
    const a = plan();
    const nodes = buildMap(a);
    assert.ok(nodes.length >= a.sequence.length);
    const after = buildMap(plan({ sequence: [...a.sequence, { id: "e5", channel: "email", day: 20, purpose: "proof", branch: "always" }] }));
    const d = diffMaps(nodes, after);
    assert.ok([...d.added].some((id) => id.includes("e5")), `added: ${[...d.added].join(", ")}`);
  });
  it("builds a homeowner plan from a homeowner playbook", () => {
    const p = planFromPlaybook({ fields: { "customers.profile": { value: "Homeowners with older roofs", status: "confirmed" } } } as never, "Book 10 inspections");
    assert.equal(p.audience.kind, "homeowners");
    assert.equal(p.meetingGoal, 10);
    assert.equal(p.sequence[0].channel, "email");
  });
});

describe("stable json", () => {
  it("ignores key order", () => {
    assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
    assert.ok(sameJson({ x: [1, 2] }, { x: [1, 2] }));
    assert.ok(!sameJson({ x: [1, 2] }, { x: [2, 1] }));
  });
});
