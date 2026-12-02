import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { campaign, campaignMessage, campaignRevision, playbookVersion } from "@/db/schema";
import { planFromPlaybook, type PlaybookSnapshot } from "./defaults";
import { CampaignPlanSchema, diffPlans, normalizePlan, type CampaignPlan } from "./plan";

export async function latestPlaybook(workspaceId: string) {
  const [v] = await db
    .select({ version: playbookVersion.version, snapshot: playbookVersion.snapshot, createdAt: playbookVersion.createdAt })
    .from(playbookVersion)
    .where(eq(playbookVersion.workspaceId, workspaceId))
    .orderBy(desc(playbookVersion.version))
    .limit(1);
  return v ? { ...v, snapshot: v.snapshot as PlaybookSnapshot } : null;
}

export async function playbookAt(workspaceId: string, version: number) {
  const [v] = await db
    .select({ snapshot: playbookVersion.snapshot })
    .from(playbookVersion)
    .where(and(eq(playbookVersion.workspaceId, workspaceId), eq(playbookVersion.version, version)))
    .limit(1);
  return v ? (v.snapshot as PlaybookSnapshot) : null;
}

export async function listCampaigns(workspaceId: string) {
  return db
    .select({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      plan: campaign.plan,
      playbookVersion: campaign.playbookVersion,
      revision: campaign.revision,
      updatedAt: campaign.updatedAt,
    })
    .from(campaign)
    .where(eq(campaign.workspaceId, workspaceId))
    .orderBy(desc(campaign.updatedAt));
}

export async function getCampaign(workspaceId: string, id: string) {
  const [c] = await db
    .select()
    .from(campaign)
    .where(and(eq(campaign.id, id), eq(campaign.workspaceId, workspaceId)))
    .limit(1);
  return c ?? null;
}

export async function listRevisions(campaignId: string, limit = 20) {
  return db
    .select()
    .from(campaignRevision)
    .where(eq(campaignRevision.campaignId, campaignId))
    .orderBy(desc(campaignRevision.revision))
    .limit(limit);
}

export async function listMessages(campaignId: string) {
  return db.select().from(campaignMessage).where(eq(campaignMessage.campaignId, campaignId)).orderBy(asc(campaignMessage.createdAt));
}

export async function createCampaign(opts: { workspaceId: string; userId: string; name: string; goal: string }) {
  const pb = await latestPlaybook(opts.workspaceId);
  if (!pb) throw new Error("Publish the playbook first. Campaigns are built on it.");
  const plan = planFromPlaybook(pb.snapshot, opts.goal);
  return db.transaction(async (tx) => {
    const [c] = await tx
      .insert(campaign)
      .values({ workspaceId: opts.workspaceId, name: opts.name, playbookVersion: pb.version, plan, createdById: opts.userId })
      .returning();
    await tx.insert(campaignRevision).values({
      campaignId: c.id,
      revision: 1,
      plan,
      playbookVersion: pb.version,
      summary: [`Started from playbook version ${pb.version}`],
      author: "system",
      createdById: opts.userId,
    });
    return c;
  });
}

export type SaveResult = { saved: false } | { saved: true; revision: number; summary: string[] };

/**
 * Save a new version of a plan. The plan is validated and normalized, the change is summarized,
 * and an approved campaign goes back to draft (changes need approval again).
 */
export async function saveRevision(opts: {
  campaignId: string;
  userId: string;
  author: "you" | "ai" | "system";
  next: CampaignPlan;
  note?: string;
  playbookVersion?: number;
}): Promise<SaveResult> {
  const parsed = CampaignPlanSchema.safeParse(opts.next);
  if (!parsed.success) throw new Error(`That plan isn't valid: ${parsed.error.issues[0]?.message ?? "unknown problem"}`);
  const next = normalizePlan(parsed.data);

  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(campaign).where(eq(campaign.id, opts.campaignId)).for("update");
    if (!c) throw new Error("Campaign not found.");
    const summary = diffPlans(c.plan, next);
    const pinChanged = opts.playbookVersion !== undefined && opts.playbookVersion !== c.playbookVersion;
    if (opts.note) summary.unshift(opts.note);
    if (!summary.length && !pinChanged) return { saved: false } as const;

    const revision = c.revision + 1;
    const pin = opts.playbookVersion ?? c.playbookVersion;
    await tx
      .update(campaign)
      .set({
        plan: next,
        revision,
        playbookVersion: pin,
        // A changed plan needs approval again. If it was sending, sending stops until then.
        ...(c.status !== "draft" ? { status: "draft" as const, approvedAt: null, approvedById: null } : {}),
      })
      .where(eq(campaign.id, c.id));
    await tx.insert(campaignRevision).values({
      campaignId: c.id,
      revision,
      plan: next,
      playbookVersion: pin,
      summary,
      author: opts.author,
      createdById: opts.userId,
    });
    return { saved: true, revision, summary } as const;
  });
}

/** Why a plan can't be approved yet, or an empty list when it can. */
export function approvalProblems(plan: CampaignPlan) {
  const problems: string[] = [];
  if (!plan.channels.email && !plan.channels.phone && !plan.channels.linkedin) problems.push("Turn on at least one channel.");
  if (!plan.sequence.length) problems.push("Add at least one step to the sequence.");
  if (!plan.goal.trim()) problems.push("Write the goal.");
  if (plan.leadSource === "search" && !plan.audience.segments.length && !plan.audience.regions.length) {
    problems.push("Say who to search for: segments or regions.");
  }
  return problems;
}
