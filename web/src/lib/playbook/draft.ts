import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { playbookEntry, playbookRun, sourceDocument, type Citation, type EntryValue } from "@/db/schema";
import { aiModelName, describeAiError, generateStructured, maxSourceChars } from "@/lib/ai/client";
import { getEntries } from "./data";
import { FIELD_BY_KEY, FIELD_KEYS, FIELDS, type FieldDef } from "./registry";
import { groupEntries, itemTitle, textToList, type EntryStatus } from "./state";

export const CUSTOMER_FIELDS = [
  "customers.profile",
  "customers.industries",
  "customers.regions",
  "customers.size",
  "customers.mustHaves",
];

const FindingSchema = z.object({
  field: z.enum(FIELD_KEYS),
  text: z.string().nullable(),
  list: z.array(z.string()).nullable(),
  item: z.array(z.object({ key: z.string(), value: z.string() })).nullable(),
  evidence: z.enum(["stated", "inferred"]),
  citations: z.array(z.object({ sourceId: z.string(), page: z.number().int().nullable(), quote: z.string() })),
});
const DraftSchema = z.object({ findings: z.array(FindingSchema) });
type Finding = z.infer<typeof FindingSchema>;

const SYSTEM_PROMPT = `You help a sales team build the playbook their outreach runs on. You read the company's own material (website pages, documents, notes) and fill in playbook fields.

How to work:
- Use only what the sources say. Every finding cites the source id it came from, the page number for documents (from the [page N] markers, otherwise null) and a short exact quote of under 30 words.
- Set evidence to "stated" only when a source says it directly. Use "inferred" for a reasonable conclusion the sources don't state. Inferred findings are shown to the team to confirm and are never used in outreach until a person confirms them, so mark anything uncertain as inferred.
- Never invent customer names, results, numbers, prices, people or awards. If the sources don't cover a field, leave it out rather than guessing. An honest gap is better than a confident guess.
- Write plainly and specifically, in the same language as the sources. Drop slogans and marketing filler.
- For text fields set "text" and leave "list" and "item" null. For list fields set "list" with short entries of a few words. For items fields return one finding per item and set "item" to key/value pairs using that field's item keys; leave a key out when the sources don't say.`;

function fieldGuide(fields: FieldDef[]) {
  return fields
    .map((f) => {
      let line = `- ${f.key} [${f.type}${f.required ? ", required" : ""}] ${f.label}: ${f.aiGuide}`;
      if (f.itemFields) {
        const keys = f.itemFields.map((i) => (i.options ? `${i.key} (one of: ${i.options.join(" / ")})` : i.key));
        line += ` Item keys: ${keys.join(", ")}.`;
      }
      return line;
    })
    .join("\n");
}

function escapeAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

type SourceForDraft = { id: string; kind: string; title: string; url: string | null; content: string };

function citationLabel(source: SourceForDraft, page: number | null) {
  return page ? `${source.title} · p.${page}` : source.title;
}

function toValue(def: FieldDef, finding: Finding): EntryValue | null {
  if (def.type === "items") {
    const allowed = new Map((def.itemFields ?? []).map((f) => [f.key, f]));
    const record: Record<string, string> = {};
    for (const { key, value } of finding.item ?? []) {
      const itemField = allowed.get(key);
      const v = value?.trim();
      if (!itemField || !v) continue;
      record[key] = itemField.options && !itemField.options.includes(v) ? itemField.options.find((o) => o.toLowerCase() === v.toLowerCase()) ?? v : v;
    }
    return Object.keys(record).length ? record : null;
  }
  if (def.type === "list") {
    const list = textToList((finding.list ?? []).join("\n"));
    return list.length ? list : null;
  }
  const text = finding.text?.trim();
  return text ? text : null;
}

/** Write findings into the playbook. Values a person confirmed are never overwritten. */
async function applyFindings(opts: {
  workspaceId: string;
  userId: string;
  findings: Finding[];
  sources: SourceForDraft[];
  allowedFields: Set<string>;
  trustedStatus: EntryStatus;
}) {
  const { workspaceId, userId, findings, sources, allowedFields, trustedStatus } = opts;
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const current = groupEntries(await getEntries(workspaceId));

  const byField = new Map<string, Finding[]>();
  for (const f of findings) {
    if (!allowedFields.has(f.field) || !FIELD_BY_KEY.has(f.field)) continue;
    byField.set(f.field, [...(byField.get(f.field) ?? []), f]);
  }

  const toDelete: string[] = [];
  const toInsert: (typeof playbookEntry.$inferInsert)[] = [];

  const citationsOf = (f: Finding): Citation[] =>
    f.citations
      .filter((c) => sourceById.has(c.sourceId))
      .map((c) => {
        const s = sourceById.get(c.sourceId)!;
        return { sourceId: s.id, label: citationLabel(s, c.page), page: c.page, url: s.url, quote: c.quote.slice(0, 300) };
      });
  const statusOf = (f: Finding, citations: Citation[]): EntryStatus =>
    f.evidence === "stated" && citations.length > 0 ? trustedStatus : "inferred";

  for (const [key, list] of byField) {
    const def = FIELD_BY_KEY.get(key)!;
    const existing = current.get(key) ?? [];
    const confirmed = existing.filter((e) => e.status === "confirmed");
    const replaceable = existing.filter((e) => e.status !== "confirmed").map((e) => e.id);

    if (def.type === "items") {
      toDelete.push(...replaceable);
      const seen = new Set(confirmed.map((e) => itemTitle(def, e.value).toLowerCase()).filter(Boolean));
      let position = confirmed.length;
      for (const f of list) {
        const value = toValue(def, f);
        if (!value) continue;
        const title = itemTitle(def, value).toLowerCase();
        if (title && seen.has(title)) continue;
        if (title) seen.add(title);
        const citations = citationsOf(f);
        toInsert.push({ workspaceId, fieldKey: key, value, position: position++, status: statusOf(f, citations), citations, updatedById: userId });
      }
      continue;
    }

    if (confirmed.length) continue;
    toDelete.push(...replaceable);
    if (def.type === "list") {
      const merged = textToList(list.flatMap((f) => f.list ?? []).join("\n"));
      if (!merged.length) continue;
      const citations = list.flatMap(citationsOf);
      const stated = list.some((f) => f.evidence === "stated" && citationsOf(f).length > 0);
      toInsert.push({ workspaceId, fieldKey: key, value: merged, status: stated ? trustedStatus : "inferred", citations, updatedById: userId });
    } else {
      const f = list.find((x) => toValue(def, x)) ?? list[0];
      const value = toValue(def, f);
      if (!value) continue;
      const citations = citationsOf(f);
      toInsert.push({ workspaceId, fieldKey: key, value, status: statusOf(f, citations), citations, updatedById: userId });
    }
  }

  await db.transaction(async (tx) => {
    if (toDelete.length) await tx.delete(playbookEntry).where(inArray(playbookEntry.id, toDelete));
    if (toInsert.length) await tx.insert(playbookEntry).values(toInsert);
  });
  return toInsert.length;
}

export type DraftResult = { ok: true; written: number } | { ok: false; error: string };

/**
 * Read the workspace's sources with Claude and draft playbook answers with citations.
 * mode "all" uses the company's own sources for every field; "customers" studies the best
 * customers' websites and derives the ideal-customer filters.
 */
export async function runDraft(opts: {
  workspaceId: string;
  workspaceName: string;
  industry: string | null;
  userId: string;
  mode: "all" | "customers";
  context?: string;
}): Promise<DraftResult> {
  const { workspaceId, userId, mode } = opts;
  const kinds = mode === "customers" ? (["customer_site"] as const) : (["website", "file", "note"] as const);
  const sources = await db
    .select({ id: sourceDocument.id, kind: sourceDocument.kind, title: sourceDocument.title, url: sourceDocument.url, content: sourceDocument.content })
    .from(sourceDocument)
    .where(and(eq(sourceDocument.workspaceId, workspaceId), eq(sourceDocument.status, "ready"), inArray(sourceDocument.kind, [...kinds])));

  if (sources.length === 0) {
    return { ok: false, error: mode === "customers" ? "None of your best customers' websites could be read." : "Add a website, a document or a note first." };
  }
  const totalChars = sources.reduce((n, s) => n + s.content.length, 0);
  const limit = maxSourceChars();
  if (totalChars > limit) {
    return { ok: false, error: `Your sources add up to ${Math.round(totalChars / 1000)}k characters, over the ${Math.round(limit / 1000)}k limit for one draft with the current AI model. Remove a few pages or files and try again.` };
  }

  const fields = mode === "customers" ? FIELDS.filter((f) => CUSTOMER_FIELDS.includes(f.key)) : FIELDS;
  const sourceBlocks = sources
    .map((s) => `<source id="${s.id}" kind="${s.kind}" title="${escapeAttr(s.title)}"${s.url ? ` url="${escapeAttr(s.url)}"` : ""}>\n${s.content}\n</source>`)
    .join("\n\n");

  const intro =
    mode === "customers"
      ? `These are the websites of ${opts.workspaceName}'s best customers. Work out what those customers have in common, so we can find more companies like them. Use "stated" when the customers' own pages support the finding.\n\n${opts.context ?? ""}`
      : `These are the sources for ${opts.workspaceName}${opts.industry ? ` (${opts.industry})` : ""}.`;

  const userText = `${intro}\n\n${sourceBlocks}\n\nFill in these playbook fields:\n${fieldGuide(fields)}`;

  const [run] = await db
    .insert(playbookRun)
    .values({ workspaceId, kind: mode === "customers" ? "customers" : "draft", status: "running", model: aiModelName(), createdById: userId })
    .returning({ id: playbookRun.id });

  try {
    const result = await generateStructured({ system: SYSTEM_PROMPT, user: userText, schema: DraftSchema });
    const parsed = result.data;

    const written = await applyFindings({
      workspaceId,
      userId,
      findings: parsed.findings,
      sources,
      allowedFields: new Set(fields.map((f) => f.key)),
      trustedStatus: mode === "customers" ? "derived" : "sourced",
    });

    await db
      .update(playbookRun)
      .set({
        status: "done",
        findings: written,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        finishedAt: new Date(),
      })
      .where(eq(playbookRun.id, run.id));
    return { ok: true, written };
  } catch (error) {
    const message = describeAiError(error);
    await db.update(playbookRun).set({ status: "failed", error: message, finishedAt: new Date() }).where(eq(playbookRun.id, run.id));
    return { ok: false, error: message };
  }
}

// Exported for tests.
export const __test = { applyFindings, toValue, DraftSchema };
