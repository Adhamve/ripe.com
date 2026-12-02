"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { campaign, campaignMessage, campaignRevision } from "@/db/schema";
import { aiEnabled, describeAiError, generateStructured } from "@/lib/ai/client";
import { getWorkspaceContext, type WorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { CAMPAIGN_AI_SYSTEM, CampaignAiSchema, campaignAiPrompt } from "@/lib/campaigns/ai";
import {
  BRANCHES,
  defaultSequence,
  newStepId,
  PURPOSES,
  SETTINGS,
  STEP_CHANNELS,
  type CampaignPlan,
  type Step,
} from "@/lib/campaigns/plan";
import { approvalProblems, createCampaign, getCampaign, latestPlaybook, saveRevision } from "@/lib/campaigns/service";

export type CampaignActionState = { ok?: string; error?: string; details?: string[] } | undefined;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}
function lines(fd: FormData, key: string) {
  return str(fd, key)
    .split(/\r?\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
}
function int(fd: FormData, key: string, fallback: number) {
  const n = Number.parseInt(str(fd, key), 10);
  return Number.isFinite(n) ? n : fallback;
}

async function editable(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { campaign: ["update"] })) throw new Error("Your role can't edit campaigns.");
  const c = await getCampaign(ctx.workspace.id, str(fd, "campaignId"));
  if (!c) throw new Error("Campaign not found.");
  return { ctx, c };
}

async function save(ctx: WorkspaceContext, c: { id: string }, next: CampaignPlan, author: "you" | "ai" = "you") {
  const result = await saveRevision({ campaignId: c.id, userId: ctx.user.id, author, next });
  refresh();
  return result;
}

export async function createCampaignAction(_prev: CampaignActionState, fd: FormData): Promise<CampaignActionState> {
  const slug = str(fd, "slug");
  const ctx = await getWorkspaceContext(slug);
  if (!can(ctx.role, { campaign: ["create"] })) return { error: "Your role can't create campaigns." };
  const name = str(fd, "name");
  const goal = str(fd, "goal");
  if (name.length < 2) return { error: "Give the campaign a name." };
  if (goal.length < 5) return { error: "Write the goal, for example: Book 10 inspections in 6 weeks." };
  let id: string;
  try {
    id = (await createCampaign({ workspaceId: ctx.workspace.id, userId: ctx.user.id, name, goal })).id;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't create the campaign." };
  }
  redirect(`/w/${slug}/campaigns/${id}`);
}

export async function setOption(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const key = str(fd, "key");
  const value = str(fd, "value");
  const setting = SETTINGS.find((s) => s.key === key);
  if (!setting || !setting.options.some(([v]) => v === value)) throw new Error("Unknown setting.");
  await save(ctx, c, { ...c.plan, [key]: value } as CampaignPlan);
}

export async function toggleChannel(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const channel = str(fd, "channel") as keyof CampaignPlan["channels"];
  if (!["email", "phone", "linkedin"].includes(channel)) throw new Error("Unknown channel.");
  const channels = { ...c.plan.channels, [channel]: !c.plan.channels[channel] };
  // Changing channels rebuilds the sequence from the defaults for the new mix.
  await save(ctx, c, { ...c.plan, channels, sequence: defaultSequence(channels, c.plan.audience.kind) });
}

export async function setAudienceKind(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const kind = str(fd, "kind") === "homeowners" ? "homeowners" : "businesses";
  if (kind === c.plan.audience.kind) return;
  const channels = { ...c.plan.channels, linkedin: kind === "homeowners" ? false : c.plan.channels.linkedin };
  await save(ctx, c, { ...c.plan, channels, audience: { ...c.plan.audience, kind }, sequence: defaultSequence(channels, kind) });
}

export async function saveBasics(fd: FormData) {
  const { ctx, c } = await editable(fd);
  await save(ctx, c, {
    ...c.plan,
    goal: str(fd, "goal").slice(0, 300),
    offering: str(fd, "offering").slice(0, 160),
    language: str(fd, "language").slice(0, 80) || c.plan.language,
    targetLeads: Math.min(5000, Math.max(10, int(fd, "targetLeads", c.plan.targetLeads))),
    meetingGoal: Math.min(1000, Math.max(0, int(fd, "meetingGoal", c.plan.meetingGoal))),
    dailyEmails: Math.min(500, Math.max(5, int(fd, "dailyEmails", c.plan.dailyEmails))),
    audience: {
      ...c.plan.audience,
      segments: lines(fd, "segments"),
      regions: lines(fd, "regions"),
      titles: lines(fd, "titles"),
      size: str(fd, "size").slice(0, 160),
      exclusions: lines(fd, "exclusions"),
    },
  });
}

export async function updateStep(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const id = str(fd, "stepId");
  const channel = str(fd, "channel") as Step["channel"];
  const purpose = str(fd, "purpose") as Step["purpose"];
  const branch = (str(fd, "branch") || "always") as Step["branch"];
  if (!STEP_CHANNELS.includes(channel) || !PURPOSES.includes(purpose) || !BRANCHES.includes(branch)) throw new Error("Invalid step.");
  const day = Math.min(90, Math.max(0, int(fd, "day", 0)));
  const fixedPurpose: Step["purpose"] = channel === "call" ? "call" : purpose === "call" ? "value" : purpose;
  const sequence = c.plan.sequence.map((s): Step => (s.id === id ? { ...s, channel, purpose: fixedPurpose, day, branch } : s));
  await save(ctx, c, { ...c.plan, sequence });
}

export async function removeStep(fd: FormData) {
  const { ctx, c } = await editable(fd);
  await save(ctx, c, { ...c.plan, sequence: c.plan.sequence.filter((s) => s.id !== str(fd, "stepId")) });
}

export async function addStep(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const channel = str(fd, "channel") as Step["channel"];
  if (!STEP_CHANNELS.includes(channel)) throw new Error("Unknown channel.");
  const lastDay = c.plan.sequence.reduce((m, s) => Math.max(m, s.day), 0);
  const step: Step = {
    id: newStepId(c.plan, channel),
    channel,
    day: c.plan.sequence.length ? lastDay + 3 : 0,
    purpose: channel === "call" ? "call" : "value",
    branch: "always",
  };
  // A step on a channel that's off turns that channel on.
  const key = channel === "email" ? "email" : channel === "call" ? "phone" : "linkedin";
  await save(ctx, c, { ...c.plan, channels: { ...c.plan.channels, [key]: true }, sequence: [...c.plan.sequence, step] });
}

export async function revertTo(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const revision = int(fd, "revision", 0);
  const [r] = await db
    .select()
    .from(campaignRevision)
    .where(and(eq(campaignRevision.campaignId, c.id), eq(campaignRevision.revision, revision)))
    .limit(1);
  if (!r) throw new Error("That version no longer exists.");
  await saveRevision({ campaignId: c.id, userId: ctx.user.id, author: "you", next: r.plan, note: `Went back to version ${revision}` });
  refresh();
}

export async function approveCampaign(_prev: CampaignActionState, fd: FormData): Promise<CampaignActionState> {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { campaign: ["approve"] })) return { error: "Only owners and managers can approve campaigns." };
  const c = await getCampaign(ctx.workspace.id, str(fd, "campaignId"));
  if (!c) return { error: "Campaign not found." };
  const problems = approvalProblems(c.plan);
  if (problems.length) return { error: "Not ready to approve yet.", details: problems };
  await db.update(campaign).set({ status: "ready", approvedAt: new Date(), approvedById: ctx.user.id }).where(eq(campaign.id, c.id));
  refresh();
  return { ok: "Approved. It will start sending once email sending arrives in phase 5." };
}

export async function usePlaybookVersion(fd: FormData) {
  const { ctx, c } = await editable(fd);
  const pb = await latestPlaybook(ctx.workspace.id);
  if (!pb || pb.version === c.playbookVersion) return;
  await saveRevision({
    campaignId: c.id,
    userId: ctx.user.id,
    author: "you",
    next: c.plan,
    note: `Now uses playbook version ${pb.version}`,
    playbookVersion: pb.version,
  });
  refresh();
}

export async function askAi(_prev: CampaignActionState, fd: FormData): Promise<CampaignActionState> {
  const { ctx, c } = await editable(fd);
  const request = str(fd, "message");
  if (request.length < 3) return { error: "Tell the AI what to change." };
  if (!aiEnabled()) return { error: "AI is off. Set AI_PROVIDER=ollama in web/.env.local and restart." };
  const pb = await latestPlaybook(ctx.workspace.id);

  await db.insert(campaignMessage).values({ campaignId: c.id, role: "user", content: request, createdById: ctx.user.id });
  try {
    const { data } = await generateStructured({
      system: CAMPAIGN_AI_SYSTEM,
      user: campaignAiPrompt(c.plan, pb?.snapshot ?? null, request),
      schema: CampaignAiSchema,
    });
    const result = await saveRevision({ campaignId: c.id, userId: ctx.user.id, author: "ai", next: data.plan });
    const reply = result.saved ? data.reply : `${data.reply} (Nothing in the plan changed.)`;
    await db.insert(campaignMessage).values({
      campaignId: c.id,
      role: "assistant",
      content: reply,
      revision: result.saved ? result.revision : null,
    });
    refresh();
    return result.saved ? { ok: reply, details: result.summary } : { ok: reply };
  } catch (error) {
    const message = describeAiError(error);
    await db.insert(campaignMessage).values({ campaignId: c.id, role: "assistant", content: `I couldn't do that: ${message}` });
    refresh();
    return { error: message };
  }
}
