// Pure helpers for reading inbound email. No I/O, so they're easy to test.

/** Lines that start the quoted earlier message in common mail apps, in English and Spanish. */
const QUOTE_HEADERS = [
  /^On .{4,200} wrote:\s*$/i,
  /^El .{4,200} escribi[oó]:\s*$/i,
  /^-{2,}\s*Original Message\s*-{2,}/i,
  /^-{2,}\s*Mensaje original\s*-{2,}/i,
  /^From:\s.+/i,
  /^De:\s.+/i,
  /^_{10,}$/,
];

/** Their words only: cut the quoted thread and the signature separator. */
export function stripQuoted(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Some apps wrap "On ... wrote:" over two lines.
    const joined = `${line} ${lines[i + 1] ?? ""}`.trim();
    if (line.startsWith(">") || QUOTE_HEADERS.some((r) => r.test(line.trim())) || /^On .{4,200} wrote:$/i.test(joined)) break;
    if (line.trim() === "--" || line.trim() === "-- ") break;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** A delivery failure notice rather than a person writing back. */
export function isBounce(from: string, subject: string | null | undefined) {
  return /mailer-daemon|postmaster/i.test(from) || /undeliver|delivery (status notification|has failed|failure)|returned mail|failure notice|no se pudo entregar/i.test(subject ?? "");
}

/** An automatic reply (out of office, vacation). Mail apps mark these with standard headers. */
export function isAutoReply(headers: Map<string, unknown> | Record<string, unknown>, subject: string | null | undefined) {
  const get = (k: string) => String((headers instanceof Map ? headers.get(k) : headers[k]) ?? "").toLowerCase();
  const auto = get("auto-submitted");
  if (auto && auto !== "no") return true;
  if (get("x-autoreply") || get("x-autorespond")) return true;
  if (["bulk", "auto_reply", "junk"].includes(get("precedence"))) return true;
  return /^(auto(matic)? reply|out of (the )?office|respuesta autom[aá]tica|fuera de la oficina)/i.test(subject ?? "");
}

/** Message ids mentioned in In-Reply-To and References, without angle brackets. */
export function referencedIds(inReplyTo: unknown, references: unknown) {
  const raw = [inReplyTo, references].flat().filter(Boolean).join(" ");
  return [...new Set((raw.match(/<[^<>\s]+>/g) ?? []).map((x) => x.slice(1, -1)))];
}
