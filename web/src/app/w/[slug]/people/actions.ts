"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { activity, deal, person, pipelineStage } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext } from "@/lib/dal";
import { importCsv, recheckEmails } from "@/lib/leads/import";
import { enqueueResearch, kickResearch } from "@/lib/leads/research";
import { can } from "@/lib/permissions";

export type PeopleActionState = { ok?: string; error?: string; details?: string[] } | undefined;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

export async function importLeads(_prev: PeopleActionState, fd: FormData): Promise<PeopleActionState> {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["create"] })) return { error: "Your role can't import leads." };
  const file = fd.get("file");
  let text = str(fd, "text");
  if (file instanceof File && file.size > 0) {
    if (file.size > 10 * 1024 * 1024) return { error: "CSV files can be up to 10 MB." };
    text = await file.text();
  }
  if (!text) return { error: "Choose a CSV file or paste the rows." };
  const kind = fd.get("kind") === "homeowner" ? "homeowner" : "business_contact";
  try {
    const r = await importCsv({ workspaceId: ctx.workspace.id, userId: ctx.user.id, text, kind });
    refresh();
    const details = [
      `Columns matched: ${r.matched.join(", ") || "none"}`,
      r.ignored.length ? `Ignored columns: ${r.ignored.join(", ")}` : "",
      r.duplicates ? `${r.duplicates} skipped as duplicates (same email)` : "",
      r.skippedDnc ? `${r.skippedDnc} skipped because they're on your do-not-contact list` : "",
      r.skippedEmpty ? `${r.skippedEmpty} empty rows skipped` : "",
      r.emailIssues ? `${r.emailIssues} emails look undeliverable (bad format or the domain takes no mail)` : "",
    ].filter(Boolean);
    return { ok: `Imported ${r.added} ${r.added === 1 ? "lead" : "leads"}.`, details };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The import failed." };
  }
}

export async function researchLeads(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't research leads.");
  if (!aiEnabled()) throw new Error("AI is off. Set AI_PROVIDER=ollama in web/.env.local and restart.");
  let ids = str(fd, "ids").split(",").filter(Boolean);
  if (!ids.length) {
    // "Research new leads": everything with a business website that hasn't been researched yet.
    const rows = await db
      .select({ id: person.id })
      .from(person)
      .where(and(eq(person.workspaceId, ctx.workspace.id), eq(person.kind, "business_contact"), inArray(person.researchStatus, ["idle", "failed"])))
      .limit(200);
    ids = rows.map((r) => r.id);
  }
  await enqueueResearch(ctx.workspace.id, ids);
  after(() => kickResearch());
  refresh();
}

export async function checkEmails(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't change leads.");
  await recheckEmails(ctx.workspace.id);
  refresh();
}

export async function addNote(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't add notes.");
  const personId = str(fd, "personId");
  const body = str(fd, "body");
  if (!body) return;
  const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, personId), eq(person.workspaceId, ctx.workspace.id)));
  if (!p) throw new Error("Lead not found.");
  await db.insert(activity).values({ workspaceId: ctx.workspace.id, personId, actorId: ctx.user.id, type: "note", body: body.slice(0, 4000) });
  refresh();
}

export async function addToPipeline(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't change the pipeline.");
  const personId = str(fd, "personId");
  const [p] = await db.select().from(person).where(and(eq(person.id, personId), eq(person.workspaceId, ctx.workspace.id)));
  if (!p) throw new Error("Lead not found.");
  const [existing] = await db.select({ id: deal.id }).from(deal).where(eq(deal.personId, p.id)).limit(1);
  if (existing) return;
  const [first] = await db
    .select({ key: pipelineStage.key })
    .from(pipelineStage)
    .where(eq(pipelineStage.workspaceId, ctx.workspace.id))
    .orderBy(asc(pipelineStage.position))
    .limit(1);
  await db.insert(deal).values({
    workspaceId: ctx.workspace.id,
    personId: p.id,
    companyId: p.companyId,
    title: [p.firstName, p.lastName].filter(Boolean).join(" "),
    stageKey: first?.key ?? "new",
    ownerId: ctx.user.id,
  });
  await db.insert(activity).values({ workspaceId: ctx.workspace.id, personId: p.id, actorId: ctx.user.id, type: "note", outcome: "deal_created", body: "Added to the pipeline." });
  refresh();
}

export async function moveDeal(fd: FormData) {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't change the pipeline.");
  const stageKey = str(fd, "stageKey");
  const [stage] = await db
    .select()
    .from(pipelineStage)
    .where(and(eq(pipelineStage.workspaceId, ctx.workspace.id), eq(pipelineStage.key, stageKey)));
  if (!stage) throw new Error("Unknown stage.");
  const [d] = await db.select().from(deal).where(and(eq(deal.id, str(fd, "dealId")), eq(deal.workspaceId, ctx.workspace.id)));
  if (!d || d.stageKey === stageKey) return;
  await db
    .update(deal)
    .set({ stageKey, closedAt: stage.isWon || stage.isLost ? new Date() : null })
    .where(eq(deal.id, d.id));
  await db.insert(activity).values({
    workspaceId: ctx.workspace.id,
    personId: d.personId,
    dealId: d.id,
    actorId: ctx.user.id,
    type: "status_change",
    outcome: `stage:${stageKey}`,
    body: `Moved to ${stage.label}.`,
    metadata: { from: d.stageKey, to: stageKey },
  });
  refresh();
}
