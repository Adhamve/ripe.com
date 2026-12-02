import type { DraftCheck } from "@/db/schema";

const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{|\}\}|<[A-Z][A-Z _]{2,30}>|\bINSERT\b|\bTBD\b/;
// A local model sometimes spills its JSON fields or tool tags into the text.
const GARBLED = /factIndexes|<\/?tool_call>|"\s*\}\s*$|^\s*\{\s*"|\bsubject"\s*:/m;
// Numbers worth checking: amounts, percentages, counts. Ignore small numbers and day words.
const NUMBER = /(?:[$€£]\s?)?\d[\d,.]*\s?(?:%|k\b|m\b)?/gi;

function normalizeNumber(n: string) {
  return n.toLowerCase().replace(/[$€£,\s]/g, "").replace(/\.$/, "");
}

/**
 * Automatic checks on a draft. Blockers must be fixed before approval; warnings need a human look.
 * `context` is all the text the writer was allowed to use (facts and playbook answers).
 */
export function checkDraft(opts: {
  channel: string;
  subject: string | null;
  body: string;
  banned: string[];
  context: string;
  emailStatus?: string | null;
  /** Earlier messages to the same person, so a follow-up doesn't repeat them. */
  earlier?: { label: string; body: string }[];
}): DraftCheck[] {
  const checks: DraftCheck[] = [];
  const text = `${opts.subject ?? ""}\n${opts.body}`;
  if (!opts.body.trim()) checks.push({ level: "blocker", message: "The message is empty." });
  if (GARBLED.test(text)) checks.push({ level: "blocker", message: "The writer's output got garbled (notes or code leaked into the message)." });
  else if (PLACEHOLDER.test(text)) checks.push({ level: "blocker", message: "Contains a placeholder like [Name] or {{...}}." });
  for (const phrase of opts.banned) {
    const p = phrase.trim();
    if (p.length >= 3 && text.toLowerCase().includes(p.toLowerCase())) {
      checks.push({ level: "blocker", message: `Uses "${p}", which your playbook says never to say.` });
    }
  }
  const ctx = opts.context.toLowerCase().replace(/[$€£,\s]/g, "");
  const seen = new Set<string>();
  for (const m of text.match(NUMBER) ?? []) {
    const n = normalizeNumber(m);
    const digits = n.replace(/\D/g, "");
    if (digits.length === 0 || (Number(digits) < 10 && !n.includes("%")) || seen.has(n)) continue;
    seen.add(n);
    if (!ctx.includes(n)) checks.push({ level: "warning", message: `Mentions "${m.trim()}", which isn't in any source.` });
  }
  const words = opts.body.trim().split(/\s+/).length;
  if (opts.channel === "email" && words > 170) checks.push({ level: "warning", message: `Long for a cold email (${words} words).` });
  if (opts.channel === "linkedin_message" && opts.body.length > 300) checks.push({ level: "warning", message: "Over 300 characters for LinkedIn." });
  if (opts.channel === "email" && (opts.emailStatus === "no_mx" || opts.emailStatus === "invalid")) {
    checks.push({ level: "warning", message: "This lead's email address may bounce." });
  }
  for (const e of opts.earlier ?? []) {
    if (overlap(opts.body, e.body) >= 0.7) {
      checks.push({ level: "warning", message: `Says nearly the same as an earlier message (${e.label}).` });
      break;
    }
  }
  return checks;
}

function wordSet(s: string) {
  return new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/** Share of the smaller text's words that also appear in the other (0 to 1). */
export function overlap(a: string, b: string) {
  const x = wordSet(a);
  const y = wordSet(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.min(x.size, y.size);
}
