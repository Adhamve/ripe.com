"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { messageDraft } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { getCampaign } from "@/lib/campaigns/service";
import { getWorkspaceContext } from "@/lib/dal";
import { approve, enrollLeads, queueWriting, redo, reject } from "@/lib/drafts/service";
import { kickWriter } from "@/lib/drafts/writer";
import { can } from "@/lib/permissions";

export type DraftActionState = { ok?: string; error?: string; details?: string[] } | undefined;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

async function campaignFor(fd: FormData, permission: "update" | "approve" = "update") {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { campaign: [permission] })) throw new Error(permission === "approve" ? "Only owners and managers can approve messages." : "Your role can't edit campaigns.");
  const c = await getCampaign(ctx.workspace.id, str(fd, "campaignId"));
  if (!c) throw new Error("Campaign not found.");
  return { ctx, c };
}

export async function enrollAction(fd: FormData) {
  const { ctx, c } = await campaignFor(fd);
  const ids = str(fd, "ids").split(",").filter(Boolean);
  await enrollLeads(c.id, ctx.workspace.id, ids.length ? ids : undefined);
  refresh();
}

export async function writeDraftsAction(fd: FormData) {
  const { c } = await campaignFor(fd);
  if (!aiEnabled()) throw new Error("AI is off. Set AI_PROVIDER=ollama in web/.env.local and restart.");
  await queueWriting(c.id);
  after(() => kickWriter());
  refresh();
}

async function draftFor(fd: FormData, campaignId: string) {
  const [d] = await db
    .select()
    .from(messageDraft)
    .where(and(eq(messageDraft.id, str(fd, "draftId")), eq(messageDraft.campaignId, campaignId)));
  if (!d) throw new Error("Draft not found.");
  return d;
}

export async function approveDraft(_prev: DraftActionState, fd: FormData): Promise<DraftActionState> {
  let ctx, c;
  try {
    ({ ctx, c } = await campaignFor(fd, "approve"));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Not allowed." };
  }
  const d = await draftFor(fd, c.id);
  const result = await approve(d, ctx.user.id, {
    subject: d.channel === "email" ? str(fd, "subject") : null,
    body: fd.has("body") ? String(fd.get("body")) : undefined,
  });
  refresh();
  if (!result.ok) return { error: "Fix these first:", details: result.blockers };
  return { ok: result.edited ? "Approved with your edits. Future drafts will learn from them." : "Approved." };
}

export async function rejectDraft(fd: FormData) {
  const { ctx, c } = await campaignFor(fd, "approve");
  await reject(await draftFor(fd, c.id), ctx.user.id);
  refresh();
}

export async function redoDraft(fd: FormData) {
  const { c } = await campaignFor(fd);
  await redo(await draftFor(fd, c.id));
  after(() => kickWriter());
  refresh();
}

export async function approveAllClean(fd: FormData) {
  const { ctx, c } = await campaignFor(fd, "approve");
  await db
    .update(messageDraft)
    .set({ status: "approved", reviewedById: ctx.user.id, reviewedAt: new Date() })
    .where(and(eq(messageDraft.campaignId, c.id), eq(messageDraft.status, "pending"), sql`jsonb_array_length(${messageDraft.checks}) = 0`));
  refresh();
}
