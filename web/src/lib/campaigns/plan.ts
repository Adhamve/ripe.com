// The campaign plan: the single source of truth for a campaign.
// The live map is drawn from it by code, the AI edits it, and (in phase 5) the runner executes it.
import { z } from "zod";

export const STEP_CHANNELS = ["email", "call", "linkedin_invite", "linkedin_message"] as const;
export const PURPOSES = ["opener", "value", "proof", "objection", "breakup", "call"] as const;
export const BRANCHES = ["always", "if_accepted", "if_not_accepted"] as const;

export const StepSchema = z.object({
  id: z.string().min(1).max(40),
  channel: z.enum(STEP_CHANNELS),
  day: z.number().int().min(0).max(90),
  purpose: z.enum(PURPOSES),
  branch: z.enum(BRANCHES),
});

export const CampaignPlanSchema = z.object({
  goal: z.string().max(300),
  offering: z.string().max(160),
  audience: z.object({
    kind: z.enum(["businesses", "homeowners"]),
    segments: z.array(z.string()).max(20),
    regions: z.array(z.string()).max(20),
    titles: z.array(z.string()).max(20),
    size: z.string().max(160),
    exclusions: z.array(z.string()).max(30),
  }),
  leadSource: z.enum(["search", "lookalike", "import", "manual"]),
  research: z.enum(["light", "standard", "deep"]),
  channels: z.object({ email: z.boolean(), phone: z.boolean(), linkedin: z.boolean() }),
  language: z.string().max(80),
  approval: z.enum(["every", "first20", "auto"]),
  replies: z.enum(["draft", "auto"]),
  crm: z.enum(["builtin", "sync"]),
  targetLeads: z.number().int().min(10).max(5000),
  meetingGoal: z.number().int().min(0).max(1000),
  dailyEmails: z.number().int().min(5).max(500),
  sequence: z.array(StepSchema).max(20),
});

export type CampaignPlan = z.infer<typeof CampaignPlanSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Channels = CampaignPlan["channels"];

export const PURPOSE_LABEL: Record<Step["purpose"], string> = {
  opener: "Opener",
  value: "Value",
  proof: "Proof",
  objection: "Objection",
  breakup: "Close the loop",
  call: "Call",
};

export const PURPOSE_DETAIL: Record<Step["purpose"], string> = {
  opener: "Opens with the angle for this lead.",
  value: "The outcome, in their terms.",
  proof: "One real result from your playbook.",
  objection: "Answers the objection they're most likely to have.",
  breakup: "A short, polite last note.",
  call: "Your caller gets the brief. The outcome picks the next step.",
};

export const CHANNEL_LABEL: Record<Step["channel"], string> = {
  email: "Email",
  call: "Call",
  linkedin_invite: "Connect request",
  linkedin_message: "LinkedIn message",
};

/** Choice settings shown as segmented controls. Order and labels are used by the UI and the change log. */
export const SETTINGS = [
  { key: "leadSource", label: "Lead source", options: [["search", "Search"], ["lookalike", "Lookalikes"], ["import", "Import a list"], ["manual", "Added by hand"]] },
  { key: "research", label: "Research", options: [["light", "Light"], ["standard", "Standard"], ["deep", "Deep"]] },
  { key: "approval", label: "Approval", options: [["every", "Every message"], ["first20", "First 20"], ["auto", "Automatic"]] },
  { key: "replies", label: "Replies", options: [["draft", "Draft for me"], ["auto", "Handle them"]] },
  { key: "crm", label: "CRM", options: [["builtin", "Built-in"], ["sync", "Built-in + yours"]] },
] as const;

export type SettingKey = (typeof SETTINGS)[number]["key"];

export function settingLabel(key: SettingKey, value: string) {
  const s = SETTINGS.find((x) => x.key === key);
  return (s?.options as readonly (readonly [string, string])[] | undefined)?.find(([v]) => v === value)?.[1] ?? value;
}

const BRANCH_ORDER = { always: 0, if_accepted: 1, if_not_accepted: 2 } as const;

/** The default sequence for a set of channels. Email-first: email carries the sequence, calls sit between emails. */
export function defaultSequence(channels: Channels, kind: CampaignPlan["audience"]["kind"]): Step[] {
  const li = channels.linkedin && kind !== "homeowners";
  const steps: Step[] = [];
  if (li) {
    steps.push({ id: "li0", channel: "linkedin_invite", day: 0, purpose: "opener", branch: "always" });
    steps.push({ id: "li1", channel: "linkedin_message", day: 1, purpose: "opener", branch: "if_accepted" });
    steps.push({ id: "li2", channel: "linkedin_message", day: 4, purpose: "proof", branch: "if_accepted" });
    steps.push({ id: "li3", channel: "linkedin_message", day: 8, purpose: "breakup", branch: "if_accepted" });
  }
  if (channels.email) {
    const branch = li ? "if_not_accepted" : "always";
    const start = li ? 14 : 0;
    steps.push({ id: "e1", channel: "email", day: start, purpose: "opener", branch });
    steps.push({ id: "e2", channel: "email", day: start + 3, purpose: "value", branch });
    steps.push({ id: "e3", channel: "email", day: start + 7, purpose: "objection", branch });
    if (!li) steps.push({ id: "e4", channel: "email", day: start + 12, purpose: "breakup", branch });
  }
  if (channels.phone) {
    const onlyPhone = !channels.email && !li;
    const days = onlyPhone ? [0, 2, 5] : [1, 5];
    days.forEach((day, i) => steps.push({ id: `c${i + 1}`, channel: "call", day, purpose: "call", branch: "always" }));
  }
  return sortSteps(steps);
}

export function sortSteps(steps: Step[]) {
  return [...steps].sort((a, b) => BRANCH_ORDER[a.branch] - BRANCH_ORDER[b.branch] || a.day - b.day || a.id.localeCompare(b.id));
}

/** Make a plan consistent: no steps on channels that are off, no LinkedIn for homeowners, unique ids. */
export function normalizePlan(plan: CampaignPlan): CampaignPlan {
  const home = plan.audience.kind === "homeowners";
  const channels = { ...plan.channels, linkedin: plan.channels.linkedin && !home };
  const allowed = (s: Step) =>
    (s.channel === "email" && channels.email) ||
    (s.channel === "call" && channels.phone) ||
    ((s.channel === "linkedin_invite" || s.channel === "linkedin_message") && channels.linkedin);
  const seen = new Set<string>();
  const sequence = plan.sequence.filter(allowed).map((s, i) => {
    let id = s.id.trim() || `s${i + 1}`;
    while (seen.has(id)) id = `${id}_${i}`;
    seen.add(id);
    // Without LinkedIn there is no invite to accept, so branches collapse.
    const branch = channels.linkedin ? s.branch : "always";
    return { ...s, id, branch };
  });
  const clean = (list: string[]) => [...new Set(list.map((x) => x.trim()).filter(Boolean))];
  return {
    ...plan,
    channels,
    audience: {
      ...plan.audience,
      segments: clean(plan.audience.segments),
      regions: clean(plan.audience.regions),
      titles: clean(plan.audience.titles),
      exclusions: clean(plan.audience.exclusions),
    },
    sequence: sortSteps(sequence),
  };
}

function listChange(label: string, a: string[], b: string[]) {
  const added = b.filter((x) => !a.includes(x));
  const removed = a.filter((x) => !b.includes(x));
  const parts = [...added.map((x) => `+${x}`), ...removed.map((x) => `−${x}`)];
  return parts.length ? `${label}: ${parts.join(", ")}` : null;
}

function stepName(s: Step) {
  const base = `${CHANNEL_LABEL[s.channel]} on day ${s.day}`;
  return s.channel === "email" || s.channel === "linkedin_message" ? `${base} (${PURPOSE_LABEL[s.purpose].toLowerCase()})` : base;
}

/** Human-readable lines describing what changed between two plans. */
export function diffPlans(a: CampaignPlan, b: CampaignPlan): string[] {
  const out: string[] = [];
  if (a.goal !== b.goal) out.push(`Goal: ${b.goal || "cleared"}`);
  if (a.offering !== b.offering) out.push(`Offering: ${b.offering || "none"}`);
  if (a.audience.kind !== b.audience.kind) out.push(`Audience: ${b.audience.kind === "homeowners" ? "Homeowners" : "Businesses"}`);
  for (const [key, label] of [["segments", "Segments"], ["regions", "Regions"], ["titles", "Titles"], ["exclusions", "Exclusions"]] as const) {
    const line = listChange(label, a.audience[key], b.audience[key]);
    if (line) out.push(line);
  }
  if (a.audience.size !== b.audience.size) out.push(`Size: ${b.audience.size || "any"}`);
  for (const s of SETTINGS) {
    const from = a[s.key];
    const to = b[s.key];
    if (from !== to) out.push(`${s.label}: ${settingLabel(s.key, from)} → ${settingLabel(s.key, to)}`);
  }
  for (const c of ["email", "phone", "linkedin"] as const) {
    if (a.channels[c] !== b.channels[c]) out.push(`${c === "email" ? "Email" : c === "phone" ? "Phone" : "LinkedIn"} ${b.channels[c] ? "on" : "off"}`);
  }
  if (a.language !== b.language) out.push(`Language: ${b.language}`);
  if (a.targetLeads !== b.targetLeads) out.push(`Target: ${b.targetLeads} leads`);
  if (a.meetingGoal !== b.meetingGoal) out.push(`Meeting goal: ${b.meetingGoal}`);
  if (a.dailyEmails !== b.dailyEmails) out.push(`Emails per day: ${b.dailyEmails}`);

  const before = new Map(a.sequence.map((s) => [s.id, s]));
  const after = new Map(b.sequence.map((s) => [s.id, s]));
  for (const [id, s] of after) {
    const p = before.get(id);
    if (!p) out.push(`Added ${stepName(s)}`);
    else if (p.channel !== s.channel || p.day !== s.day || p.purpose !== s.purpose || p.branch !== s.branch) {
      out.push(`Changed ${stepName(p)} to ${stepName(s)}`);
    }
  }
  for (const [id, s] of before) if (!after.has(id)) out.push(`Removed ${stepName(s)}`);
  return out;
}

/** A short, unused id for a new step on a channel. */
export function newStepId(plan: CampaignPlan, channel: Step["channel"]) {
  const prefix = channel === "email" ? "e" : channel === "call" ? "c" : "li";
  const ids = new Set(plan.sequence.map((s) => s.id));
  let n = 1;
  while (ids.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
