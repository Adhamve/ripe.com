"use server";

import { and, eq, inArray, like, max, or } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { playbookEntry, playbookVersion, sourceDocument, type EntryValue } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext, type WorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { crawlSite, normalizeUrl } from "@/lib/playbook/crawl";
import { getPlaybook } from "@/lib/playbook/data";
import { runDraft } from "@/lib/playbook/draft";
import { extractFile } from "@/lib/playbook/extract";
import { FIELD_BY_KEY, FIELDS } from "@/lib/playbook/registry";
import { sameValue, textToList } from "@/lib/playbook/state";

export type ActionState = { ok?: string; error?: string; details?: string[] } | undefined;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

async function editor(fd: FormData): Promise<WorkspaceContext> {
  const ctx = await getWorkspaceContext(str(fd, "slug"));
  if (!can(ctx.role, { playbook: ["update"] })) throw new Error("Only owners and managers can edit the playbook.");
  return ctx;
}

// ---------- Sources ----------

export async function addWebsite(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  const url = normalizeUrl(str(fd, "url"));
  if (!url) return { error: "Enter a website address like example.com." };
  try {
    const { pages, errors, host } = await crawlSite(url.toString(), 10);
    await db.transaction(async (tx) => {
      // Re-reading a site replaces its earlier pages.
      await tx
        .delete(sourceDocument)
        .where(
          and(
            eq(sourceDocument.workspaceId, ctx.workspace.id),
            eq(sourceDocument.kind, "website"),
            or(like(sourceDocument.url, `%://${host}%`), like(sourceDocument.url, `%://www.${host}%`)),
          ),
        );
      await tx.insert(sourceDocument).values(
        pages.map((p) => {
          const path = new URL(p.url).pathname;
          return {
            workspaceId: ctx.workspace.id,
            kind: "website" as const,
            title: `${host}${path === "/" ? "" : path}`,
            url: p.url,
            content: `# ${p.title}\n${p.text}`,
            charCount: p.text.length,
            truncated: p.truncated ? 1 : 0,
            createdById: ctx.user.id,
          };
        }),
      );
    });
    refresh();
    return {
      ok: `Read ${pages.length} ${pages.length === 1 ? "page" : "pages"} from ${host}.`,
      details: errors.length ? [`${errors.length} pages couldn't be read.`] : undefined,
    };
  } catch (error) {
    return { error: error instanceof Error ? `Couldn't read that site. ${error.message}` : "Couldn't read that site." };
  }
}

export async function uploadFiles(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: "Choose at least one file." };
  const done: string[] = [];
  const failed: string[] = [];
  for (const file of files.slice(0, 10)) {
    try {
      const out = await extractFile(file);
      await db.insert(sourceDocument).values({
        workspaceId: ctx.workspace.id,
        kind: "file",
        title: file.name,
        fileName: file.name,
        mimeType: out.mimeType,
        pageCount: out.pages,
        content: out.text,
        charCount: out.text.length,
        truncated: out.truncated ? 1 : 0,
        createdById: ctx.user.id,
      });
      done.push(file.name);
    } catch (error) {
      failed.push(`${file.name}: ${error instanceof Error ? error.message : "couldn't be read"}`);
    }
  }
  refresh();
  if (done.length === 0) return { error: "None of the files could be read.", details: failed };
  return { ok: `Added ${done.length} ${done.length === 1 ? "file" : "files"}.`, details: failed.length ? failed : undefined };
}

export async function addNote(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  const title = str(fd, "title") || "Notes";
  const text = str(fd, "text");
  if (text.length < 20) return { error: "Write a little more, at least a couple of sentences." };
  await db.insert(sourceDocument).values({
    workspaceId: ctx.workspace.id,
    kind: "note",
    title,
    content: text,
    charCount: text.length,
    createdById: ctx.user.id,
  });
  refresh();
  return { ok: "Note added." };
}

export async function deleteSource(fd: FormData) {
  const ctx = await editor(fd);
  await db
    .delete(sourceDocument)
    .where(and(eq(sourceDocument.id, str(fd, "sourceId")), eq(sourceDocument.workspaceId, ctx.workspace.id)));
  refresh();
}

// ---------- AI drafting ----------

export async function draftFromSources(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  if (!aiEnabled()) return { error: "AI drafting is off. Set AI_PROVIDER=ollama (free, local) or add ANTHROPIC_API_KEY in web/.env.local, then restart." };
  const result = await runDraft({
    workspaceId: ctx.workspace.id,
    workspaceName: ctx.workspace.name,
    industry: ctx.workspace.industry,
    userId: ctx.user.id,
    mode: "all",
  });
  refresh();
  if (!result.ok) return { error: result.error };
  return { ok: `Drafted ${result.written} answers. Check anything marked inferred before you publish.` };
}

export async function studyBestCustomers(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  if (!aiEnabled()) return { error: "AI is off. Set AI_PROVIDER=ollama (free, local) or add ANTHROPIC_API_KEY in web/.env.local, then restart." };
  const { byField } = await getPlaybook(ctx.workspace.id);
  const best = (byField.get("customers.best") ?? [])
    .map((e) => e.value as Record<string, string>)
    .filter((v) => typeof v === "object" && v.website?.trim());
  if (best.length === 0) return { error: "Add at least one best customer with a website first." };

  const errors: string[] = [];
  const pages: { title: string; url: string; content: string }[] = [];
  for (const c of best.slice(0, 10)) {
    try {
      const site = await crawlSite(c.website, 2);
      for (const p of site.pages) pages.push({ title: `${c.name || site.host} (customer)`, url: p.url, content: `# ${p.title}\n${p.text}` });
    } catch (error) {
      errors.push(`${c.name || c.website}: ${error instanceof Error ? error.message : "couldn't be read"}`);
    }
  }
  await db.transaction(async (tx) => {
    await tx.delete(sourceDocument).where(and(eq(sourceDocument.workspaceId, ctx.workspace.id), eq(sourceDocument.kind, "customer_site")));
    if (pages.length) {
      await tx.insert(sourceDocument).values(
        pages.map((p) => ({ workspaceId: ctx.workspace.id, kind: "customer_site" as const, title: p.title, url: p.url, content: p.content, charCount: p.content.length, createdById: ctx.user.id })),
      );
    }
  });

  const context = `What the team says about these customers:\n${best.map((c) => `- ${c.name ?? c.website}: ${c.why ?? "no notes"}`).join("\n")}`;
  const result = await runDraft({
    workspaceId: ctx.workspace.id,
    workspaceName: ctx.workspace.name,
    industry: ctx.workspace.industry,
    userId: ctx.user.id,
    mode: "customers",
    context,
  });
  refresh();
  if (!result.ok) return { error: result.error, details: errors.length ? errors : undefined };
  return { ok: `Studied ${best.length - errors.length} customers and suggested ${result.written} filters.`, details: errors.length ? errors : undefined };
}

// ---------- Editing ----------

function readValue(fd: FormData, type: string): EntryValue {
  if (type === "list") return textToList(str(fd, "value"));
  return str(fd, "value");
}

export async function saveField(fd: FormData) {
  const ctx = await editor(fd);
  const def = FIELD_BY_KEY.get(str(fd, "fieldKey"));
  if (!def || def.type === "items") throw new Error("Unknown field.");
  const value = readValue(fd, def.type);
  const empty = Array.isArray(value) ? value.length === 0 : value === "";

  const existing = await db
    .select({ id: playbookEntry.id, value: playbookEntry.value })
    .from(playbookEntry)
    .where(and(eq(playbookEntry.workspaceId, ctx.workspace.id), eq(playbookEntry.fieldKey, def.key)));

  await db.transaction(async (tx) => {
    if (existing.length === 1 && !empty && sameValue(existing[0].value, value)) {
      // Unchanged: the person is confirming what was found, so keep its citations.
      await tx.update(playbookEntry).set({ status: "confirmed", updatedById: ctx.user.id }).where(eq(playbookEntry.id, existing[0].id));
      return;
    }
    if (existing.length) await tx.delete(playbookEntry).where(inArray(playbookEntry.id, existing.map((e) => e.id)));
    if (!empty) {
      await tx.insert(playbookEntry).values({ workspaceId: ctx.workspace.id, fieldKey: def.key, value, status: "confirmed", citations: [], updatedById: ctx.user.id });
    }
  });
  refresh();
}

export async function saveItem(fd: FormData) {
  const ctx = await editor(fd);
  const def = FIELD_BY_KEY.get(str(fd, "fieldKey"));
  if (!def || def.type !== "items") throw new Error("Unknown field.");
  const value: Record<string, string> = {};
  for (const f of def.itemFields ?? []) {
    const v = str(fd, `item.${f.key}`);
    if (v) value[f.key] = v;
  }
  if (Object.keys(value).length === 0) return;

  const entryId = str(fd, "entryId");
  if (entryId) {
    const [current] = await db
      .select({ value: playbookEntry.value })
      .from(playbookEntry)
      .where(and(eq(playbookEntry.id, entryId), eq(playbookEntry.workspaceId, ctx.workspace.id)));
    if (!current) return;
    const unchanged = sameValue(current.value, value);
    await db
      .update(playbookEntry)
      .set({ value, status: "confirmed", ...(unchanged ? {} : { citations: [] }), updatedById: ctx.user.id })
      .where(eq(playbookEntry.id, entryId));
  } else {
    const [{ value: top }] = await db
      .select({ value: max(playbookEntry.position) })
      .from(playbookEntry)
      .where(and(eq(playbookEntry.workspaceId, ctx.workspace.id), eq(playbookEntry.fieldKey, def.key)));
    await db.insert(playbookEntry).values({
      workspaceId: ctx.workspace.id,
      fieldKey: def.key,
      value,
      position: (top ?? -1) + 1,
      status: "confirmed",
      citations: [],
      updatedById: ctx.user.id,
    });
  }
  refresh();
}

export async function confirmEntry(fd: FormData) {
  const ctx = await editor(fd);
  await db
    .update(playbookEntry)
    .set({ status: "confirmed", updatedById: ctx.user.id })
    .where(and(eq(playbookEntry.id, str(fd, "entryId")), eq(playbookEntry.workspaceId, ctx.workspace.id)));
  refresh();
}

export async function deleteEntry(fd: FormData) {
  const ctx = await editor(fd);
  await db
    .delete(playbookEntry)
    .where(and(eq(playbookEntry.id, str(fd, "entryId")), eq(playbookEntry.workspaceId, ctx.workspace.id)));
  refresh();
}

// ---------- Versions ----------

export async function publishVersion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await editor(fd);
  const { byField, readiness } = await getPlaybook(ctx.workspace.id);
  if (!readiness.ready) {
    return { error: `${readiness.requiredTotal - readiness.requiredDone} required answers are still missing or unconfirmed.` };
  }

  // Inferred values are left out of the published playbook: outreach only ever sees trusted facts.
  const fields: Record<string, unknown> = {};
  for (const def of FIELDS) {
    const entries = (byField.get(def.key) ?? []).filter((e) => e.status !== "inferred");
    if (!entries.length) continue;
    fields[def.key] =
      def.type === "items"
        ? entries.map((e) => ({ value: e.value, status: e.status, citations: e.citations }))
        : { value: entries[0].value, status: entries[0].status, citations: entries[0].citations };
  }

  const [{ value: latest }] = await db
    .select({ value: max(playbookVersion.version) })
    .from(playbookVersion)
    .where(eq(playbookVersion.workspaceId, ctx.workspace.id));
  const version = (latest ?? 0) + 1;
  await db.insert(playbookVersion).values({
    workspaceId: ctx.workspace.id,
    version,
    snapshot: { version, publishedAt: new Date().toISOString(), fields },
    readiness: readiness.percent,
    note: str(fd, "note") || null,
    createdById: ctx.user.id,
  });
  refresh();
  return { ok: `Published version ${version}. New campaigns will use it.` };
}
