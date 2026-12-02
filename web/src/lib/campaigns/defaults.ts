import { stableStringify } from "@/lib/stable-json";
import { defaultSequence, normalizePlan, type CampaignPlan } from "./plan";

type FieldSnap = { value: unknown } | { value: unknown }[];
export type PlaybookSnapshot = { version?: number; fields?: Record<string, FieldSnap> };

function single(snap: PlaybookSnapshot, key: string): unknown {
  const f = snap.fields?.[key];
  return f && !Array.isArray(f) ? f.value : undefined;
}
function items(snap: PlaybookSnapshot, key: string): Record<string, string>[] {
  const f = snap.fields?.[key];
  return Array.isArray(f) ? f.map((x) => (x.value ?? {}) as Record<string, string>) : [];
}
const asList = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);
const asText = (v: unknown) => (typeof v === "string" ? v : "");

/** Offerings named in a published playbook, for the campaign's offering picker. */
export function offeringsOf(snap: PlaybookSnapshot) {
  return items(snap, "offer.offerings")
    .map((o) => o.name)
    .filter(Boolean);
}

/** A first plan built from the published playbook. Email-first: email is on, the other channels are off. */
export function planFromPlaybook(snap: PlaybookSnapshot, goal: string): CampaignPlan {
  const titles = items(snap, "buyers.roles").flatMap((r) => (r.titles ?? "").split(",").map((t) => t.trim()));
  const segments = asList(single(snap, "customers.industries"));
  const homeHint = [...titles, ...segments, asText(single(snap, "customers.profile"))].join(" ");
  const kind = /homeowner|home owner|single-family|residential/i.test(homeHint) ? "homeowners" : "businesses";
  const channels = { email: true, phone: false, linkedin: false };
  const meetings = Number(goal.match(/\b(\d{1,3})\b/)?.[1] ?? 10);

  return normalizePlan({
    goal,
    offering: offeringsOf(snap)[0] ?? "",
    audience: {
      kind,
      segments,
      regions: asList(single(snap, "customers.regions")),
      titles: titles.filter(Boolean),
      size: asText(single(snap, "customers.size")),
      exclusions: asList(single(snap, "customers.disqualifiers")),
    },
    leadSource: "search",
    research: "standard",
    channels,
    language: asList(single(snap, "voice.languages"))[0] ?? "English",
    approval: "every",
    replies: "draft",
    crm: "builtin",
    targetLeads: 200,
    meetingGoal: Math.min(meetings, 1000),
    dailyEmails: 50,
    sequence: defaultSequence(channels, kind),
  });
}

/** Field keys whose values differ between two published playbook versions. */
export function changedFields(a: PlaybookSnapshot, b: PlaybookSnapshot) {
  const keys = new Set([...Object.keys(a.fields ?? {}), ...Object.keys(b.fields ?? {})]);
  const strip = (f: FieldSnap | undefined) =>
    stableStringify(f === undefined ? null : Array.isArray(f) ? f.map((x) => x.value) : f.value);
  return [...keys].filter((k) => strip(a.fields?.[k]) !== strip(b.fields?.[k]));
}
