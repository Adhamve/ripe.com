// Draws the live campaign map from a plan. Plain code, no AI: the map is always a faithful view of the plan.
import type { SectionKey } from "@/lib/playbook/registry";
import { CHANNEL_LABEL, PURPOSE_DETAIL, PURPOSE_LABEL, type CampaignPlan } from "./plan";

export const STAGES = [
  ["find", "Find"],
  ["research", "Research"],
  ["contact", "Contact"],
  ["write", "Write"],
  ["reach", "Reach"],
  ["converse", "Converse"],
] as const;
export type StageKey = (typeof STAGES)[number][0];

export type MapNode = {
  id: string;
  stage: StageKey;
  title: string;
  detail: string;
  uses: SectionKey[];
  day?: string;
  branch?: string;
  warn?: boolean;
};

function list(items: string[], max = 3) {
  if (!items.length) return "";
  return items.length > max ? `${items.slice(0, max).join(", ")} +${items.length - max}` : items.join(", ");
}

const BRANCH_LABEL = { always: undefined, if_accepted: "If accepted", if_not_accepted: "If not accepted in 14 days" } as const;

export function buildMap(plan: CampaignPlan): MapNode[] {
  const N: MapNode[] = [];
  const add = (stage: StageKey, id: string, title: string, detail: string, uses: SectionKey[] = [], extra: Partial<MapNode> = {}) =>
    N.push({ stage, id, title, detail, uses, ...extra });
  const home = plan.audience.kind === "homeowners";
  const { email, phone } = plan.channels;
  const li = plan.channels.linkedin && !home;
  const where = list(plan.audience.regions);
  const who = list(plan.audience.segments);

  // Find
  if (plan.leadSource === "search") {
    add("find", "source", home ? "Pull homeowner records" : "Search companies", `${who || "Your ideal customers"}${where ? ` in ${where}` : ""}. Target ${plan.targetLeads} leads.`, ["customers"]);
  } else if (plan.leadSource === "lookalike") {
    add("find", "source", home ? "Find similar neighborhoods" : "Find lookalikes", `Like your best customers. Target ${plan.targetLeads} leads.`, ["customers"]);
  } else if (plan.leadSource === "import") {
    add("find", "source", "Import your list", "A CSV, cleaned and de-duplicated.");
  } else {
    add("find", "source", "Leads you add by hand", "Added one at a time on the board.");
  }
  add(
    "find",
    "fit",
    "Check fit",
    `${home ? "Service area, home type, roof age." : "Scores each company against your filters."}${plan.audience.exclusions.length ? ` Excludes ${list(plan.audience.exclusions, 2)}.` : ""} Drops anyone on do-not-contact.`,
    ["customers", "dnc"],
  );

  // Research
  if (home) {
    add("research", "site", "Property details", "Roof age from permits, home value, years owned.", ["customers"]);
    if (plan.research !== "light") {
      add("research", "news", "Storm reports", "Hail and wind events by zip code, last 90 days.", ["triggers"]);
      add("research", "signals", "Match your triggers", "Storm hit, older roof, new owner.", ["triggers"]);
    }
    if (plan.research === "deep") add("research", "hiring", "Nearby roofing permits", "Neighbors who just replaced a roof.", ["triggers", "proof"]);
  } else {
    add("research", "site", "Read their website", "What they sell, size, markets. Each fact keeps its link.", ["offer"]);
    if (plan.research !== "light") {
      add("research", "news", "Collect dated news", "Last 6 months only. Undated items are dropped.", ["triggers"]);
      add("research", "signals", "Match your triggers", plan.research === "deep" ? "News, job posts and registry events, ranked." : "News, ranked against your triggers.", ["triggers"]);
    }
    if (plan.research === "deep") {
      add("research", "hiring", "Scan job posts", "Hiring for roles that signal a need for you.", ["triggers", "buyers"]);
      add("research", "registry", "Check tenders & registries", "New branches, licenses, public tenders.", ["triggers"]);
    }
  }
  add(
    "research",
    "angle",
    "Pick the angle",
    plan.research === "light" ? "Uses your fallback angle. No signal research at this depth." : "Ties one cited signal to the offer, or falls back.",
    ["triggers", "offer", "proof"],
  );

  // Contact
  if (home) add("contact", "committee", "Find the owner's contact", "Phone and email from the owner record.");
  else add("contact", "committee", "Find the right people", plan.audience.titles.length ? `Titles: ${list(plan.audience.titles)}.` : "Decision maker first, champion second.", ["buyers"]);
  if (email) add("contact", "verify", home ? "Verify email" : "Verify work email", "Risky and catch-all addresses are skipped.");
  if (phone) add("contact", "phonechk", home ? "Scrub Do Not Call lists" : "Find direct phone", home ? "National and state lists. Listed numbers are never called." : "Checked against Do Not Call lists.", home ? ["dnc"] : ["buyers", "dnc"]);
  if (li) add("contact", "liprofile", "Match LinkedIn profile", "Confirms role and company are current.", ["buyers"]);

  // Write
  const chs = [email && "Email", phone && "Calls", li && "LinkedIn"].filter(Boolean).join(" + ") || "No channel";
  add("write", "write", "Write messages", `${chs} · ${plan.language}. Uses sourced or confirmed facts only.`, ["offer", "buyers", "proof", "voice", "conversion", "triggers"]);
  if (phone) add("write", "brief", "Call brief for your callers", "Why now, the opener, likely objections with your answers.", ["triggers", "objections", "offer"]);
  const appr = {
    every: ["You approve every message", "Nothing sends until you approve it."],
    first20: ["You approve the first 20", "Then it sends on its own; you get a daily sample."],
    auto: ["Sends automatically", "Spot checks only. Pause any time."],
  }[plan.approval];
  add("write", "approve", appr[0], appr[1]);

  // Reach: the sequence itself
  const counters: Record<string, number> = {};
  for (const s of plan.sequence) {
    counters[s.channel] = (counters[s.channel] ?? 0) + 1;
    const n = counters[s.channel];
    const title =
      s.channel === "linkedin_invite"
        ? "Connect request"
        : s.channel === "call"
          ? `Call ${n}`
          : `${CHANNEL_LABEL[s.channel]} ${n} · ${PURPOSE_LABEL[s.purpose].toLowerCase()}`;
    const detail = s.channel === "linkedin_invite" ? "No note. Waits up to 14 days." : PURPOSE_DETAIL[s.purpose];
    add("reach", `step:${s.id}`, title, detail, s.channel === "email" ? ["voice"] : [], {
      day: `Day ${s.day}`,
      branch: li ? BRANCH_LABEL[s.branch] : undefined,
    });
  }
  if (!plan.sequence.length) add("reach", "none", "No steps yet", "Turn on a channel or add a step.", [], { warn: true });
  if (email) add("reach", "pace", "Sending pace", `Up to ${plan.dailyEmails} emails a day, spread across your mailboxes.`);

  // Converse
  if (phone) add("converse", "outcome", "Log call outcome", "Booked, call back, not interested, wrong number.", ["conversion"]);
  add("converse", "sort", "Sort replies", "Interested, question, not now, opt-out.", ["conversion"]);
  add(
    "converse",
    "reply",
    plan.replies === "auto" ? "Reply and handle objections" : "Draft replies for you",
    plan.replies === "auto" ? "Uses your real answers. Hands pricing and legal questions to you." : "You review and send each reply.",
    ["objections", "proof", "voice"],
  );
  add(
    "converse",
    "book",
    home ? "Book the inspection" : "Book the meeting",
    `${plan.meetingGoal ? `Goal: ${plan.meetingGoal}. ` : ""}Checks the qualified criteria first.`,
    ["conversion"],
  );
  add("converse", "crm", "Update the pipeline", "The timeline keeps every email, call and note.");
  if (plan.crm === "sync") add("converse", "sync", "Sync to your CRM", "Two-way mirror to GoHighLevel, HubSpot or JobNimbus.");
  add("converse", "suppress", "Honor opt-outs", "Added to do-not-contact for every campaign.", ["dnc"]);
  return N;
}

function sig(n: MapNode) {
  return [n.title, n.detail, n.day ?? "", n.branch ?? "", n.warn ? "w" : ""].join("|");
}

/** Which nodes are new or changed between two maps, and which were removed. */
export function diffMaps(before: MapNode[] | null, after: MapNode[]) {
  const added = new Set<string>();
  const changed = new Set<string>();
  const removed: MapNode[] = [];
  if (!before) return { added, changed, removed };
  const prev = new Map(before.map((n) => [n.id, n]));
  const cur = new Map(after.map((n) => [n.id, n]));
  for (const n of after) {
    const p = prev.get(n.id);
    if (!p) added.add(n.id);
    else if (sig(p) !== sig(n)) changed.add(n.id);
  }
  for (const [id, n] of prev) if (!cur.has(id)) removed.push(n);
  return { added, changed, removed };
}

export function mapStats(plan: CampaignPlan, nodes: MapNode[]) {
  const steps = plan.sequence;
  const plain = steps.filter((s) => s.branch === "always").length;
  const accepted = steps.filter((s) => s.branch === "if_accepted").length;
  const notAccepted = steps.filter((s) => s.branch === "if_not_accepted").length;
  return {
    steps: nodes.length,
    research: nodes.filter((n) => n.stage === "research").length,
    touches: plain + Math.max(accepted, notAccepted),
    lastDay: steps.reduce((m, s) => Math.max(m, s.day), 0),
  };
}
