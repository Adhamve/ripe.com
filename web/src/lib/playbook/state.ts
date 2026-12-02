import type { Citation, EntryValue } from "@/db/schema";
import { sameJson } from "@/lib/stable-json";
import { FIELDS, SECTIONS, type FieldDef, type SectionKey } from "./registry";

export type EntryStatus = "confirmed" | "sourced" | "derived" | "inferred";

export type EntryRow = {
  id: string;
  fieldKey: string;
  value: EntryValue;
  status: EntryStatus;
  citations: Citation[];
  position: number;
  updatedAt: Date;
};

export type FieldState = "done" | "confirm" | "empty";

/** Trusted values may count toward readiness and be used in outreach. Inferred values may not. */
export function isTrusted(entry: EntryRow) {
  return entry.status !== "inferred";
}

export function hasContent(def: FieldDef, value: EntryValue | undefined): boolean {
  if (value == null) return false;
  if (def.type === "list") return Array.isArray(value) && value.some((v) => v.trim());
  if (def.type === "items") return typeof value === "object" && !Array.isArray(value) && Object.values(value).some((v) => v?.trim());
  return typeof value === "string" && value.trim().length > 0;
}

export function fieldState(def: FieldDef, entries: EntryRow[]): FieldState {
  const filled = entries.filter((e) => hasContent(def, e.value));
  const trusted = filled.filter(isTrusted);
  if (def.type === "items") {
    if (trusted.length >= (def.minItems ?? 1)) return "done";
    return filled.length > 0 ? "confirm" : "empty";
  }
  if (trusted.length > 0) return "done";
  return filled.length > 0 ? "confirm" : "empty";
}

export type SectionSummary = {
  key: SectionKey;
  requiredDone: number;
  requiredTotal: number;
  filled: number;
  total: number;
  needsConfirm: number;
  state: "done" | "confirm" | "partial" | "empty";
};

export type Readiness = {
  percent: number;
  requiredDone: number;
  requiredTotal: number;
  inferredCount: number;
  ready: boolean;
  sections: Record<SectionKey, SectionSummary>;
  /** Fields the interview should ask about: required gaps first, then optional ones. */
  gaps: { def: FieldDef; state: FieldState }[];
};

export function groupEntries(entries: EntryRow[]) {
  const map = new Map<string, EntryRow[]>();
  for (const e of entries) {
    const list = map.get(e.fieldKey) ?? [];
    list.push(e);
    map.set(e.fieldKey, list);
  }
  return map;
}

export function computeReadiness(byField: Map<string, EntryRow[]>): Readiness {
  const sections = {} as Record<SectionKey, SectionSummary>;
  for (const s of SECTIONS) {
    sections[s.key] = { key: s.key, requiredDone: 0, requiredTotal: 0, filled: 0, total: 0, needsConfirm: 0, state: "empty" };
  }

  let requiredDone = 0;
  let requiredTotal = 0;
  let optionalDone = 0;
  let optionalTotal = 0;
  let inferredCount = 0;
  const requiredGaps: Readiness["gaps"] = [];
  const optionalGaps: Readiness["gaps"] = [];

  for (const def of FIELDS) {
    const entries = byField.get(def.key) ?? [];
    inferredCount += entries.filter((e) => e.status === "inferred" && hasContent(def, e.value)).length;
    const state = fieldState(def, entries);
    const sec = sections[def.section];
    sec.total += 1;
    if (state !== "empty") sec.filled += 1;
    if (state === "confirm") sec.needsConfirm += 1;
    if (def.required) {
      requiredTotal += 1;
      sec.requiredTotal += 1;
      if (state === "done") {
        requiredDone += 1;
        sec.requiredDone += 1;
      } else requiredGaps.push({ def, state });
    } else {
      optionalTotal += 1;
      if (state === "done") optionalDone += 1;
      else optionalGaps.push({ def, state });
    }
  }

  for (const sec of Object.values(sections)) {
    if (sec.filled === 0) sec.state = "empty";
    else if (sec.needsConfirm > 0) sec.state = "confirm";
    else if (sec.requiredDone === sec.requiredTotal && sec.filled === sec.total) sec.state = "done";
    else if (sec.requiredDone === sec.requiredTotal && sec.requiredTotal > 0) sec.state = "done";
    else sec.state = "partial";
  }

  const percent = Math.round(
    (requiredTotal ? (80 * requiredDone) / requiredTotal : 80) + (optionalTotal ? (20 * optionalDone) / optionalTotal : 20),
  );

  return {
    percent,
    requiredDone,
    requiredTotal,
    inferredCount,
    ready: requiredDone === requiredTotal,
    sections,
    gaps: [...requiredGaps, ...optionalGaps],
  };
}

export function listToText(value: EntryValue | undefined) {
  return Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : "";
}

export function textToList(text: string) {
  const seen = new Set<string>();
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter((l) => {
      const k = l.toLowerCase();
      if (!l || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

/** The first non-empty value of an item, used as its title. */
export function itemTitle(def: FieldDef, value: EntryValue) {
  if (typeof value !== "object" || Array.isArray(value)) return "";
  for (const f of def.itemFields ?? []) {
    const v = value[f.key]?.trim();
    if (v) return v;
  }
  return "";
}

export function sameValue(a: EntryValue | undefined, b: EntryValue | undefined) {
  return sameJson(a, b);
}
