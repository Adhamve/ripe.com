import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { parse, type HTMLElement } from "node-html-parser";

export const PAGE_CHAR_LIMIT = 20_000;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_BYTES = 2_000_000;
const USER_AGENT = "Mozilla/5.0 (compatible; PlaybookReader/0.1)";

// Pages most likely to explain what a company sells and to whom.
const PRIORITY = [
  "about", "service", "product", "solution", "pricing", "price", "plan", "case", "customer",
  "client", "testimonial", "review", "industr", "who-we", "why", "how-it", "faq", "team", "contact", "work", "project",
];
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|mov|docx?|xlsx?|pptx?|css|js|xml|json|ico)$/i;

export type CrawledPage = { url: string; title: string; text: string; truncated: boolean };

export function normalizeUrl(input: string): URL | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

/** Refuse to fetch anything that resolves to a private or local address. */
async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That address isn't a public website.");
  }
  const addresses = net.isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateIp)) throw new Error("That address isn't a public website.");
}

async function fetchHtml(start: URL): Promise<{ url: URL; html: string }> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new Error(`Redirect without a location (${res.status}).`);
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) throw new Error(`The site answered ${res.status}.`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html")) throw new Error("That page isn't HTML.");
    const buf = await res.arrayBuffer();
    return { url, html: new TextDecoder().decode(buf.slice(0, MAX_BYTES)) };
  }
  throw new Error("Too many redirects.");
}

function cleanText(root: HTMLElement) {
  for (const sel of ["script", "style", "noscript", "svg", "iframe", "template", "form", "head"]) {
    root.querySelectorAll(sel).forEach((n) => n.remove());
  }
  const body = root.querySelector("main") ?? root.querySelector("body") ?? root;
  return body.structuredText
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function sameSite(a: URL, b: URL) {
  return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
}

function score(url: URL) {
  const path = url.pathname.toLowerCase();
  const depth = path.split("/").filter(Boolean).length;
  const hits = PRIORITY.findIndex((k) => path.includes(k));
  return (hits === -1 ? 50 : hits) + depth * 3;
}

function readPage(url: URL, html: string): { page: CrawledPage; links: URL[] } {
  const root = parse(html);
  const title = root.querySelector("title")?.text.trim() || url.pathname;
  const description = root.querySelector('meta[name="description"]')?.getAttribute("content")?.trim();
  const links: URL[] = [];
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (!href || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
    try {
      const link = new URL(href, url);
      link.hash = "";
      link.search = "";
      if (sameSite(link, url) && !SKIP_EXT.test(link.pathname)) links.push(link);
    } catch {
      // ignore malformed links
    }
  }
  let text = cleanText(root);
  if (description && !text.includes(description)) text = `${description}\n${text}`;
  const truncated = text.length > PAGE_CHAR_LIMIT;
  return { page: { url: url.toString(), title, text: text.slice(0, PAGE_CHAR_LIMIT), truncated }, links };
}

/** Read a website's home page plus its most informative pages. */
export async function crawlSite(input: string, maxPages = 10): Promise<{ pages: CrawledPage[]; errors: string[]; host: string }> {
  const start = normalizeUrl(input);
  if (!start) throw new Error("Enter a website address like example.com.");

  const home = await fetchHtml(start);
  const first = readPage(home.url, home.html);
  const pages = [first.page];
  const errors: string[] = [];
  const seen = new Set([home.url.toString().replace(/\/$/, "")]);

  const queue = [...new Map(first.links.map((l) => [l.toString().replace(/\/$/, ""), l])).values()]
    .filter((l) => !seen.has(l.toString().replace(/\/$/, "")))
    .sort((a, b) => score(a) - score(b));

  for (const link of queue) {
    if (pages.length >= maxPages) break;
    const key = link.toString().replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const res = await fetchHtml(link);
      const { page } = readPage(res.url, res.html);
      if (page.text.length > 200) pages.push(page);
    } catch (error) {
      errors.push(`${link.pathname}: ${error instanceof Error ? error.message : "could not be read"}`);
    }
  }
  return { pages, errors, host: home.url.hostname.replace(/^www\./, "") };
}
