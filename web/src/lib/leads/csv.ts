// CSV parsing and column detection for lead imports. No dependencies; handles quotes, escaped quotes,
// commas, semicolons or tabs as separators, CRLF line endings and a UTF-8 BOM.

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.indexOf("\n") === -1 ? src.length : src.indexOf("\n"));
  const sep = [",", ";", "\t"].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

export const IMPORT_FIELDS = [
  "fullName",
  "firstName",
  "lastName",
  "email",
  "phone",
  "title",
  "company",
  "website",
  "street",
  "city",
  "region",
  "postalCode",
  "country",
  "whyNow",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const FIELD_LABEL: Record<ImportField, string> = {
  fullName: "Full name",
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  title: "Job title",
  company: "Company",
  website: "Website",
  street: "Street",
  city: "City",
  region: "State or region",
  postalCode: "Postal code",
  country: "Country",
  whyNow: "Why now / notes",
};

// Header spellings seen in CRM, Apollo, LinkedIn and spreadsheet exports.
const ALIASES: Record<ImportField, string[]> = {
  fullName: ["name", "full name", "fullname", "contact name", "contact", "owner name", "homeowner"],
  firstName: ["first name", "firstname", "first", "given name", "fname"],
  lastName: ["last name", "lastname", "last", "surname", "family name", "lname"],
  email: ["email", "e-mail", "email address", "work email", "mail"],
  phone: ["phone", "phone number", "mobile", "cell", "telephone", "tel", "direct phone", "work phone"],
  title: ["title", "job title", "position", "role", "designation"],
  company: ["company", "company name", "organization", "organisation", "account", "business", "employer"],
  website: ["website", "web", "url", "domain", "company website", "site", "company domain"],
  street: ["street", "address", "street address", "address 1", "address line 1", "property address"],
  city: ["city", "town"],
  region: ["state", "region", "province", "county"],
  postalCode: ["zip", "zip code", "zipcode", "postal code", "postcode"],
  country: ["country"],
  whyNow: ["why now", "notes", "note", "comment", "comments", "reason"],
};

const norm = (h: string) => h.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

/** Map each known field to a column index, from the header row. */
export function detectColumns(headers: string[]) {
  const mapping: Partial<Record<ImportField, number>> = {};
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const aliases = ALIASES[field].map(norm);
    const idx = headers.findIndex((h, i) => !used.has(i) && aliases.includes(norm(h)));
    if (idx !== -1) {
      mapping[field] = idx;
      used.add(idx);
    }
  }
  const ignored = headers.filter((_, i) => !used.has(i));
  return { mapping, ignored };
}

export function domainOf(value: string | null | undefined) {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  const fromEmail = v.includes("@") ? v.split("@").pop() : null;
  try {
    const host = fromEmail ?? new URL(/^https?:\/\//.test(v) ? v : `https://${v}`).hostname;
    return host.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

// Personal mailbox providers: an address here says nothing about the person's company.
export const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "msn.com", "icloud.com",
  "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com", "zoho.com",
]);
