import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activity, company, fact, person, workspace } from "@/db/schema";
import { aiEnabled, describeAiError, generateStructured } from "@/lib/ai/client";
import type { PlaybookSnapshot } from "@/lib/campaigns/defaults";
import { latestPlaybook } from "@/lib/campaigns/service";
import { crawlSite, type CrawledPage } from "@/lib/playbook/crawl";
import { domainOf, FREE_MAIL } from "./csv";

const ResearchSchema = z.object({
  facts: z.array(
    z.object({
      statement: z.string().max(300),
      quote: z.string().max(400),
      url: z.string(),
      evidence: z.enum(["stated", "inferred"]),
    }),
  ),
  whyNow: z.string().max(240).nullable(),
  whyNowFact: z.number().int().nullable(),
  fitScore: z.number().int().min(0).max(100),
  fitReason: z.string().max(300),
});

const SYSTEM = `You research one company for a sales team before they reach out. You get the team's ideal-customer profile and pages from the company's website.

Return:
- facts: useful facts about the company (what they do, size, locations, recent news, hiring, growth). Each fact has the exact quote from the page it came from (copied word for word, under 40 words) and that page's url. Use "stated" only when the page says it; otherwise "inferred".
- whyNow: one short line a salesperson could use as a reason to reach out now, based on one stated fact. Set whyNowFact to that fact's index. If nothing timely is stated, set both to null. Never invent events.
- fitScore: 0 to 100, how well the company matches the ideal-customer profile. fitReason: one sentence why.`;

function profileText(snap: PlaybookSnapshot | null) {
  if (!snap?.fields) return "No playbook published yet.";
  const val = (k: string) => {
    const f = snap.fields?.[k];
    if (!f) return "";
    if (Array.isArray(f)) return f.map((x) => JSON.stringify(x.value)).join("; ");
    return Array.isArray(f.value) ? (f.value as string[]).join(", ") : String(f.value ?? "");
  };
  return [
    ["Ideal customer", "customers.profile"],
    ["Industries", "customers.industries"],
    ["Regions", "customers.regions"],
    ["Size", "customers.size"],
    ["Must have", "customers.mustHaves"],
    ["Disqualifiers", "customers.disqualifiers"],
    ["What we sell", "offer.summary"],
    ["Buying triggers", "triggers.events"],
  ]
    .map(([label, key]) => (val(key) ? `${label}: ${val(key)}` : ""))
    .filter(Boolean)
    .join("\n");
}

const squash = (s: string) => s.toLowerCase().replace(/[“”"'’]/g, "").replace(/\s+/g, " ").trim();

/**
 * A quote counts only if it really appears on a page we read. Returns the page it was found on
 * (preferring the cited one; small models often cite the wrong page of the same site), or null.
 */
function findQuote(pages: CrawledPage[], url: string, quote: string): CrawledPage | null {
  const q = squash(quote);
  if (q.length < 12) return null;
  const cited = pages.find((p) => p.url === url);
  if (cited && squash(cited.text).includes(q)) return cited;
  return pages.find((p) => squash(p.text).includes(q)) ?? null;
}

function websiteFor(p: { email: string | null }, c: { domain: string | null } | null) {
  if (c?.domain) return c.domain;
  const d = domainOf(p.email);
  return d && !FREE_MAIL.has(d) ? d : null;
}

/** Research one lead: read the company's website, keep facts whose quotes check out, score fit, set why-now. */
export async function researchLead(personId: string) {
  const [row] = await db
    .select({ person, company, workspaceName: workspace.name })
    .from(person)
    .leftJoin(company, eq(person.companyId, company.id))
    .innerJoin(workspace, eq(person.workspaceId, workspace.id))
    .where(eq(person.id, personId))
    .limit(1);
  if (!row) return;
  const p = row.person;
  const fail = async (message: string) => {
    await db.update(person).set({ researchStatus: "failed", researchError: message }).where(eq(person.id, p.id));
  };

  const site = websiteFor(p, row.company);
  if (!site) return fail("No company website to read. Add a website or a work email.");
  await db.update(person).set({ researchStatus: "running", researchError: null }).where(eq(person.id, p.id));

  let pages: CrawledPage[];
  try {
    pages = (await crawlSite(site, 4)).pages;
  } catch (error) {
    return fail(`Couldn't read ${site}. ${error instanceof Error ? error.message : ""}`.trim());
  }

  const pb = await latestPlaybook(p.workspaceId);
  const pageText = pages.map((pg) => `<page url="${pg.url}">\n${pg.text.slice(0, 6000)}\n</page>`).join("\n\n");
  let data: z.infer<typeof ResearchSchema>;
  try {
    ({ data } = await generateStructured({
      system: SYSTEM,
      user: `Ideal-customer profile:\n${profileText(pb?.snapshot ?? null)}\n\nCompany: ${row.company?.name ?? site}\n\n${pageText}`,
      schema: ResearchSchema,
    }));
  } catch (error) {
    return fail(describeAiError(error));
  }

  // A fact is "sourced" only when its quote is found word for word on a page we read, and either the model
  // says the page states it or the statement is essentially the quote itself.
  const checked = data.facts.map((f) => {
    const page = findQuote(pages, f.url, f.quote);
    const s = squash(f.statement);
    const q = squash(f.quote);
    const literal = s.length >= 12 && (q.includes(s) || s.includes(q));
    const sourced = Boolean(page) && (f.evidence === "stated" || literal);
    return { ...f, url: page?.url ?? f.url, status: sourced ? ("sourced" as const) : ("inferred" as const) };
  });
  // The why-now line must rest on a fact whose quote was verified.
  const anchor = data.whyNowFact !== null ? checked[data.whyNowFact] : undefined;
  const whyNow = data.whyNow && anchor?.status === "sourced" ? data.whyNow : null;
  const sourcedCount = checked.filter((f) => f.status === "sourced").length;
  // With nothing verified there is nothing to judge fit on; don't show a made-up score.
  const fitScore = sourcedCount > 0 ? data.fitScore : null;
  const fitReason = sourcedCount > 0 ? data.fitReason : "Not enough on their website to judge fit.";

  await db.transaction(async (tx) => {
    await tx.delete(fact).where(and(eq(fact.personId, p.id), inArray(fact.status, ["sourced", "inferred"])));
    if (checked.length) {
      await tx.insert(fact).values(
        checked.map((f) => ({
          workspaceId: p.workspaceId,
          personId: p.id,
          companyId: p.companyId,
          statement: f.statement,
          sourceLabel: (() => {
            try {
              const u = new URL(f.url);
              return `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
            } catch {
              return site;
            }
          })(),
          sourceUrl: f.url,
          status: f.status,
        })),
      );
    }
    await tx
      .update(person)
      .set({
        fitScore,
        fitReason,
        whyNow: whyNow ?? p.whyNow,
        researchStatus: "done",
        researchedAt: new Date(),
        researchError: null,
      })
      .where(eq(person.id, p.id));
    await tx.insert(activity).values({
      workspaceId: p.workspaceId,
      personId: p.id,
      type: "note",
      outcome: "research",
      body: `Researched ${site}: ${sourcedCount} verified ${sourcedCount === 1 ? "fact" : "facts"}${fitScore !== null ? `, fit ${fitScore}` : ""}.`,
      metadata: { pages: pages.map((x) => x.url) },
    });
  });
}

// ---------- Queue: research runs in the background, one lead at a time ----------

const state = globalThis as unknown as { researchWorker?: Promise<void> };

export async function enqueueResearch(workspaceId: string, ids: string[]) {
  if (!ids.length) return 0;
  const rows = await db
    .update(person)
    .set({ researchStatus: "queued", researchError: null })
    .where(and(eq(person.workspaceId, workspaceId), inArray(person.id, ids), inArray(person.researchStatus, ["idle", "done", "failed"])))
    .returning({ id: person.id });
  return rows.length;
}

/** Start the worker if it isn't running. Safe to call often. */
export function kickResearch() {
  if (!aiEnabled() || state.researchWorker) return;
  state.researchWorker = (async () => {
    try {
      // Leads left "running" by a restart go back in the queue.
      await db.update(person).set({ researchStatus: "queued" }).where(eq(person.researchStatus, "running"));
      for (;;) {
        const [next] = await db.select({ id: person.id }).from(person).where(eq(person.researchStatus, "queued")).orderBy(asc(person.updatedAt)).limit(1);
        if (!next) break;
        try {
          await researchLead(next.id);
        } catch (error) {
          await db
            .update(person)
            .set({ researchStatus: "failed", researchError: error instanceof Error ? error.message : "Research failed." })
            .where(eq(person.id, next.id));
        }
      }
    } finally {
      state.researchWorker = undefined;
    }
  })();
}
