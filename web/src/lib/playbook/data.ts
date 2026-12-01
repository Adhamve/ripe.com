import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { playbookEntry, playbookRun, playbookVersion, sourceDocument } from "@/db/schema";
import { computeReadiness, groupEntries, type EntryRow } from "./state";

export async function getEntries(workspaceId: string): Promise<EntryRow[]> {
  return db
    .select({
      id: playbookEntry.id,
      fieldKey: playbookEntry.fieldKey,
      value: playbookEntry.value,
      status: playbookEntry.status,
      citations: playbookEntry.citations,
      position: playbookEntry.position,
      updatedAt: playbookEntry.updatedAt,
    })
    .from(playbookEntry)
    .where(eq(playbookEntry.workspaceId, workspaceId))
    .orderBy(asc(playbookEntry.fieldKey), asc(playbookEntry.position), asc(playbookEntry.createdAt));
}

export async function getPlaybook(workspaceId: string) {
  const entries = await getEntries(workspaceId);
  const byField = groupEntries(entries);
  return { entries, byField, readiness: computeReadiness(byField) };
}

export async function listSources(workspaceId: string) {
  return db
    .select({
      id: sourceDocument.id,
      kind: sourceDocument.kind,
      title: sourceDocument.title,
      url: sourceDocument.url,
      fileName: sourceDocument.fileName,
      pageCount: sourceDocument.pageCount,
      charCount: sourceDocument.charCount,
      truncated: sourceDocument.truncated,
      status: sourceDocument.status,
      error: sourceDocument.error,
      createdAt: sourceDocument.createdAt,
    })
    .from(sourceDocument)
    .where(eq(sourceDocument.workspaceId, workspaceId))
    .orderBy(asc(sourceDocument.kind), asc(sourceDocument.createdAt));
}

export async function listVersions(workspaceId: string) {
  return db
    .select({
      id: playbookVersion.id,
      version: playbookVersion.version,
      readiness: playbookVersion.readiness,
      note: playbookVersion.note,
      createdAt: playbookVersion.createdAt,
    })
    .from(playbookVersion)
    .where(eq(playbookVersion.workspaceId, workspaceId))
    .orderBy(desc(playbookVersion.version));
}

export async function lastRun(workspaceId: string, kind?: string) {
  const [run] = await db
    .select()
    .from(playbookRun)
    .where(kind ? and(eq(playbookRun.workspaceId, workspaceId), eq(playbookRun.kind, kind)) : eq(playbookRun.workspaceId, workspaceId))
    .orderBy(desc(playbookRun.startedAt))
    .limit(1);
  return run ?? null;
}
