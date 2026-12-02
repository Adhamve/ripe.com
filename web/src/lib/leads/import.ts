import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { company, person } from "@/db/schema";
import { latestPlaybook } from "@/lib/campaigns/service";
import { detectColumns, domainOf, FIELD_LABEL, FREE_MAIL, parseCsv, type ImportField } from "./csv";
import { checkEmail } from "./email-check";

export const MAX_IMPORT_ROWS = 5000;

export type ImportResult = {
  added: number;
  duplicates: number;
  skippedDnc: number;
  skippedEmpty: number;
  emailIssues: number;
  matched: string[];
  ignored: string[];
};

function splitName(full: string) {
  const parts = full.trim().split(/\s+/);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

/** Do-not-contact entries from the published playbook: domains and company names, lowercased. */
async function doNotContact(workspaceId: string) {
  const pb = await latestPlaybook(workspaceId);
  const f = pb?.snapshot.fields?.["dnc.companies"];
  const list = f && !Array.isArray(f) && Array.isArray(f.value) ? (f.value as string[]) : [];
  return new Set(list.map((x) => (domainOf(x) ?? x).toLowerCase().trim()).filter(Boolean));
}

/** Import leads from CSV text into a workspace. Duplicates (same email) and do-not-contact matches are skipped. */
export async function importCsv(opts: {
  workspaceId: string;
  userId: string;
  text: string;
  kind: "business_contact" | "homeowner";
}): Promise<ImportResult> {
  const rows = parseCsv(opts.text);
  if (rows.length < 2) throw new Error("The file needs a header row and at least one lead.");
  if (rows.length - 1 > MAX_IMPORT_ROWS) throw new Error(`Up to ${MAX_IMPORT_ROWS} leads per import. Split the file and try again.`);
  const [headers, ...data] = rows;
  const { mapping, ignored } = detectColumns(headers);
  if (mapping.fullName === undefined && mapping.firstName === undefined && mapping.email === undefined && mapping.company === undefined) {
    throw new Error("We couldn't find a name, email or company column. Check the header row.");
  }
  const get = (row: string[], f: ImportField) => (mapping[f] === undefined ? "" : (row[mapping[f]!] ?? "").trim());

  const dnc = await doNotContact(opts.workspaceId);
  const existing = await db
    .select({ email: person.email })
    .from(person)
    .where(eq(person.workspaceId, opts.workspaceId));
  const seenEmails = new Set(existing.map((p) => p.email?.toLowerCase()).filter(Boolean) as string[]);

  const result: ImportResult = { added: 0, duplicates: 0, skippedDnc: 0, skippedEmpty: 0, emailIssues: 0, matched: [], ignored };
  result.matched = (Object.keys(mapping) as ImportField[]).map((f) => `${FIELD_LABEL[f]} ← "${headers[mapping[f]!]}"`);

  // Companies: reuse by domain or name within the workspace.
  const companyCache = new Map<string, string>();
  const existingCompanies = await db
    .select({ id: company.id, name: company.name, domain: company.domain })
    .from(company)
    .where(eq(company.workspaceId, opts.workspaceId));
  for (const c of existingCompanies) {
    if (c.domain) companyCache.set(c.domain.toLowerCase(), c.id);
    companyCache.set(c.name.toLowerCase(), c.id);
  }

  type NewPerson = typeof person.$inferInsert;
  const batch: NewPerson[] = [];
  for (const row of data) {
    const full = get(row, "fullName");
    let firstName = get(row, "firstName");
    let lastName = get(row, "lastName");
    if (!firstName && full) ({ first: firstName, last: lastName } = splitName(full));
    const email = get(row, "email").toLowerCase();
    const companyName = get(row, "company");
    if (!firstName && !email && !companyName) {
      result.skippedEmpty++;
      continue;
    }
    if (email && seenEmails.has(email)) {
      result.duplicates++;
      continue;
    }
    const emailDomain = domainOf(email);
    const domain = domainOf(get(row, "website")) ?? (emailDomain && !FREE_MAIL.has(emailDomain) ? emailDomain : null);
    if ((domain && dnc.has(domain)) || (companyName && dnc.has(companyName.toLowerCase())) || (emailDomain && dnc.has(emailDomain))) {
      result.skippedDnc++;
      continue;
    }

    let companyId: string | null = null;
    if (opts.kind === "business_contact" && (companyName || domain)) {
      const key = (domain ?? companyName).toLowerCase();
      companyId = companyCache.get(key) ?? (companyName ? companyCache.get(companyName.toLowerCase()) : undefined) ?? null;
      if (!companyId) {
        const [c] = await db
          .insert(company)
          .values({ workspaceId: opts.workspaceId, name: companyName || domain!, domain })
          .returning({ id: company.id });
        companyId = c.id;
        companyCache.set(key, c.id);
        if (companyName) companyCache.set(companyName.toLowerCase(), c.id);
      }
    }

    if (email) seenEmails.add(email);
    batch.push({
      workspaceId: opts.workspaceId,
      companyId,
      kind: opts.kind,
      firstName: firstName || companyName || email.split("@")[0],
      lastName: lastName || null,
      title: get(row, "title") || null,
      email: email || null,
      phone: get(row, "phone") || null,
      street: get(row, "street") || null,
      city: get(row, "city") || null,
      region: get(row, "region") || null,
      postalCode: get(row, "postalCode") || null,
      country: get(row, "country") || null,
      whyNow: get(row, "whyNow") || null,
      status: "new",
      ownerId: opts.userId,
      source: "import",
    });
  }

  // Free email checks, one DNS lookup per domain.
  await Promise.all(
    batch.map(async (p) => {
      p.emailStatus = await checkEmail(p.email);
      if (p.emailStatus === "invalid" || p.emailStatus === "no_mx") result.emailIssues++;
    }),
  );

  for (let i = 0; i < batch.length; i += 500) {
    await db.insert(person).values(batch.slice(i, i + 500));
  }
  result.added = batch.length;
  return result;
}

/** Re-run the free email check on leads in a workspace (all, or the given ids). */
export async function recheckEmails(workspaceId: string, ids?: string[]) {
  const rows = await db
    .select({ id: person.id, email: person.email })
    .from(person)
    .where(ids?.length ? and(eq(person.workspaceId, workspaceId), inArray(person.id, ids)) : eq(person.workspaceId, workspaceId));
  let issues = 0;
  for (const r of rows) {
    const status = await checkEmail(r.email);
    if (status === "invalid" || status === "no_mx") issues++;
    await db.update(person).set({ emailStatus: status }).where(eq(person.id, r.id));
  }
  return { checked: rows.length, issues };
}
