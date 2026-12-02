import "server-only";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { campaign, campaignLead, company, fact, messageDraft, person, workspace } from "@/db/schema";
import { aiEnabled, aiModelName, describeAiError, generateStructured } from "@/lib/ai/client";
import type { PlaybookSnapshot } from "@/lib/campaigns/defaults";
import { CHANNEL_LABEL, PURPOSE_DETAIL, PURPOSE_LABEL, type CampaignPlan, type Step } from "@/lib/campaigns/plan";
import { playbookAt } from "@/lib/campaigns/service";
import { checkDraft } from "./checks";

const DraftSchema = z.object({
  subject: z.string().max(160).nullable(),
  body: z.string().max(3000),
  factIndexes: z.array(z.number().int()).max(10),
});

const SYSTEM = `You write one outreach message for a sales team. Write like a thoughtful person, not a marketer.

Hard rules:
- Use only the facts and playbook text you are given. Never invent results, numbers, customers, names, events or prices.
- If no fact gives a reason to reach out now, use the playbook's fallback angle instead of making one up.
- No placeholders like [Name], [Tu Nombre] or {{company}}: write the real words, or leave the detail out.
- Never write phone numbers, email addresses, street addresses or links unless they appear word for word above.
- Sign off exactly as the Sender line says. Never make up a personal name for the sender.
- Write in the language you are told. Follow the tone and never use the banned phrases.
- One clear ask at most. Short paragraphs. No subject-line tricks, no fake "Re:", no emojis.
- factIndexes lists the numbers of the facts you used.`;

const CHANNEL_RULES: Record<string, string> = {
  email: "An email. Subject: 3 to 8 words, plain. Body: 50 to 120 words, greet them by first name, end with the sender's name.",
  call: "A call brief for a human caller, not a script to read word for word. Set subject to null. Body lines: 'Why now:' one line. 'Opener:' one or two sentences. Then two 'If they say: ... / Say: ...' pairs from the playbook's objections. 'Ask:' the call to action.",
  linkedin_message: "A LinkedIn message. Set subject to null. Under 300 characters, conversational.",
};

type Snapshot = PlaybookSnapshot;
function single(s: Snapshot, k: string) {
  const f = s.fields?.[k];
  return f && !Array.isArray(f) ? f.value : undefined;
}
function items(s: Snapshot, k: string) {
  const f = s.fields?.[k];
  return Array.isArray(f) ? f.map((x) => (x.value ?? {}) as Record<string, string>) : [];
}
const asText = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");

/** The playbook text the writer may use, and the banned phrases. Inferred answers are never in a published snapshot. */
export function playbookContext(snap: Snapshot, offeringName: string, workspaceName?: string) {
  const offering = items(snap, "offer.offerings").find((o) => o.name === offeringName) ?? items(snap, "offer.offerings")[0];
  const proof = items(snap, "proof.items")
    .filter((p) => p.permission !== "Internal only")
    .map((p) => `${p.title ?? ""}${p.metric ? ` (${p.metric})` : ""}: ${p.detail ?? ""}${p.permission === "Anonymize" ? " [do not name the customer]" : ""}`);
  const objections = items(snap, "objections.items").map((o) => `"${o.objection}" -> ${o.answer}`);
  const lines = [
    ["What we sell", asText(single(snap, "offer.summary"))],
    ["Offering", offering ? Object.entries(offering).map(([k, v]) => `${k}: ${v}`).join("; ") : ""],
    ["Proof we may cite", proof.join("\n")],
    ["Objections and our answers", objections.join("\n")],
    ["Fallback angle", asText(single(snap, "triggers.fallback"))],
    ["Tone", asText(single(snap, "voice.tone"))],
    ["Sender", asText(single(snap, "voice.sender")) || (workspaceName ? `The ${workspaceName} team` : "")],
    ["Compliance", asText(single(snap, "voice.compliance"))],
    ["The ask", asText(single(snap, "conversion.cta"))],
    ["Meeting", asText(single(snap, "conversion.meeting"))],
    ["Booking link", asText(single(snap, "conversion.bookingLink"))],
  ].filter(([, v]) => v);
  const banned = Array.isArray(single(snap, "voice.banned")) ? (single(snap, "voice.banned") as string[]) : [];
  return { text: lines.map(([k, v]) => `${k}: ${v}`).join("\n"), banned };
}

/** Recent drafts a person edited before approving: before/after pairs teach the writer this team's taste. */
async function learnedEdits(campaignId: string) {
  const rows = await db
    .select({ original: messageDraft.originalBody, final: messageDraft.body })
    .from(messageDraft)
    .where(and(eq(messageDraft.campaignId, campaignId), eq(messageDraft.status, "approved"), ne(messageDraft.body, messageDraft.originalBody)))
    .orderBy(desc(messageDraft.reviewedAt))
    .limit(3);
  if (!rows.length) return "";
  return `The team edited earlier drafts like this. Match their changes in style and length:\n${rows
    .map((r, i) => `Example ${i + 1}\nYou wrote:\n${r.original}\nThey sent:\n${r.final}`)
    .join("\n\n")}`;
}

/** Write every missing draft for one enrolled lead, step by step, so later steps can follow on from earlier ones. */
export async function writeLead(enrollmentId: string) {
  const [row] = await db
    .select({ enrollment: campaignLead, campaign, person, company, workspaceName: workspace.name })
    .from(campaignLead)
    .innerJoin(campaign, eq(campaignLead.campaignId, campaign.id))
    .innerJoin(person, eq(campaignLead.personId, person.id))
    .innerJoin(workspace, eq(campaign.workspaceId, workspace.id))
    .leftJoin(company, eq(person.companyId, company.id))
    .where(eq(campaignLead.id, enrollmentId))
    .limit(1);
  if (!row) return;
  const { enrollment: e, campaign: c, person: p } = row;
  const plan = c.plan as CampaignPlan;
  await db.update(campaignLead).set({ status: "writing", error: null }).where(eq(campaignLead.id, e.id));

  const snap = await playbookAt(c.workspaceId, c.playbookVersion);
  if (!snap) {
    await db.update(campaignLead).set({ status: "failed", error: "The campaign's playbook version is missing." }).where(eq(campaignLead.id, e.id));
    return;
  }
  const pb = playbookContext(snap, plan.offering, row.workspaceName);
  const facts = await db
    .select({ id: fact.id, statement: fact.statement })
    .from(fact)
    .where(and(eq(fact.personId, p.id), inArray(fact.status, ["sourced", "confirmed"])))
    .orderBy(asc(fact.createdAt));
  const existing = await db
    .select({ stepId: messageDraft.stepId, body: messageDraft.body })
    .from(messageDraft)
    .where(and(eq(messageDraft.campaignId, c.id), eq(messageDraft.personId, p.id)));
  const done = new Map(existing.map((d) => [d.stepId, d.body]));
  const learned = await learnedEdits(c.id);
  const [{ value: reviewedCount }] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(messageDraft)
    .where(and(eq(messageDraft.campaignId, c.id), eq(messageDraft.autoApproved, 0), eq(messageDraft.status, "approved")));

  const name = [p.firstName, p.lastName].filter(Boolean).join(" ");
  const leadText = [
    `Name: ${name}`,
    p.title ? `Title: ${p.title}` : "",
    row.company?.name ? `Company: ${row.company.name}` : "",
    p.city ? `City: ${p.city}` : "",
    p.whyNow ? `Reason to reach out now: ${p.whyNow}` : "",
    facts.length ? `Facts (verified):\n${facts.map((f, i) => `${i + 1}. ${f.statement}`).join("\n")}` : "Facts: none verified. Use the fallback angle.",
  ]
    .filter(Boolean)
    .join("\n");
  const contextForChecks = `${pb.text}\n${leadText}`;

  const steps = plan.sequence.filter((s: Step) => s.channel !== "linkedin_invite");
  const written: string[] = [];
  const history: { channel: string; label: string; body: string }[] = [];
  try {
    for (const [i, s] of steps.entries()) {
      if (done.has(s.id)) {
        written.push(`${CHANNEL_LABEL[s.channel]} (day ${s.day}): ${done.get(s.id)}`);
        history.push({ channel: s.channel, label: `day ${s.day}`, body: done.get(s.id) ?? "" });
        continue;
      }
      const user = [
        `Playbook:\n${pb.text}`,
        `Lead:\n${leadText}`,
        `This message: step ${i + 1} of ${steps.length}, day ${s.day}. ${CHANNEL_RULES[s.channel] ?? CHANNEL_RULES.email}`,
        `Purpose: ${PURPOSE_LABEL[s.purpose]}. ${PURPOSE_DETAIL[s.purpose]}`,
        `Language: ${plan.language}.`,
        pb.banned.length ? `Never say: ${pb.banned.join("; ")}` : "",
        written.length ? `Earlier messages to this person (don't repeat them):\n${written.join("\n---\n")}` : "",
        learned,
      ]
        .filter(Boolean)
        .join("\n\n");
      const attempt = async (prompt: string) => {
        const { data, model } = await generateWithRetry(prompt);
        const subject = s.channel === "email" ? data.subject?.trim() || null : null;
        const body = cleanBody(data.body);
        // Call briefs are reference cards, so a second call may reuse the first brief.
        const earlier = s.channel === "call" ? [] : history.filter((h) => h.channel === s.channel);
        const checks = checkDraft({ channel: s.channel, subject, body, banned: pb.banned, context: contextForChecks, emailStatus: p.emailStatus, earlier });
        return { data, model, subject, body, checks, fixable: checks.filter(isFixable) };
      };
      // Small local models slip sometimes. One rewrite with the problems spelled out fixes most of it.
      let draft = await attempt(user);
      if (draft.fixable.length) {
        const problems = draft.fixable.map((x) => `- ${x.message}`).join("\n");
        const again = await attempt(`${user}\n\nYour last draft had these problems. Write it again without them:\n${problems}`);
        if (again.fixable.length < draft.fixable.length) draft = again;
      }
      const { data, model, subject, body, checks } = draft;
      // Approval modes: every message waits for a person; "first20" until 20 were reviewed; "auto" when nothing was flagged.
      const canAuto = checks.length === 0 && (plan.approval === "auto" || (plan.approval === "first20" && reviewedCount >= 20));
      await db
        .insert(messageDraft)
        .values({
          campaignId: c.id,
          personId: p.id,
          stepId: s.id,
          channel: s.channel,
          subject,
          body,
          originalSubject: subject,
          originalBody: body,
          status: canAuto ? "approved" : "pending",
          autoApproved: canAuto ? 1 : 0,
          checks,
          factIds: data.factIndexes.map((n) => facts[n - 1]?.id).filter(Boolean) as string[],
          playbookVersion: c.playbookVersion,
          model,
          reviewedAt: canAuto ? new Date() : null,
        })
        .onConflictDoNothing();
      written.push(`${CHANNEL_LABEL[s.channel]} (day ${s.day}): ${body}`);
      history.push({ channel: s.channel, label: `day ${s.day}`, body });
    }
    await db.update(campaignLead).set({ status: "written" }).where(eq(campaignLead.id, e.id));
  } catch (error) {
    await db.update(campaignLead).set({ status: "failed", error: describeAiError(error) }).where(eq(campaignLead.id, e.id));
  }
}

/** A message is short: cap the answer so a looping local model stops fast, and retry once when the answer is unreadable. */
async function generateWithRetry(user: string) {
  try {
    return await generateStructured({ system: SYSTEM, user, schema: DraftSchema, maxTokens: 1500 });
  } catch (error) {
    if (describeAiError(error).includes("isn't reachable")) throw error;
    return generateStructured({ system: SYSTEM, user, schema: DraftSchema, maxTokens: 1500 });
  }
}

/** Local models sometimes echo answer fields ("factIndexes: [1, 2]", "Sender: ...") or tool tags after the message. Cut them off. */
export function cleanBody(raw: string) {
  const lines = raw.split("\n");
  const cut = lines.findIndex((l) => /^\s*(factIndexes|fact_indexes|subject|sender)\s*:|<\/?tool_call>/i.test(l));
  return (cut === -1 ? lines : lines.slice(0, cut)).join("\n").trim();
}

/** Problems the writer can fix by itself; bounce risk and length are for the reviewer. */
function isFixable(x: { level: string; message: string }) {
  return x.level === "blocker" || x.message.includes("isn't in any source") || x.message.includes("nearly the same");
}

const state = globalThis as unknown as { draftWorker?: Promise<void> };

export function kickWriter() {
  if (!aiEnabled() || state.draftWorker) return;
  state.draftWorker = (async () => {
    try {
      await db.update(campaignLead).set({ status: "queued" }).where(eq(campaignLead.status, "writing"));
      for (;;) {
        const [next] = await db.select({ id: campaignLead.id }).from(campaignLead).where(eq(campaignLead.status, "queued")).orderBy(asc(campaignLead.createdAt)).limit(1);
        if (!next) break;
        await writeLead(next.id);
      }
    } finally {
      state.draftWorker = undefined;
    }
  })();
}

export { aiModelName };
