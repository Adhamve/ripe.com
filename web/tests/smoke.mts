// Smoke test against a running app (npm run dev): signs in with the local test accounts from DEV.md,
// opens every page and read endpoint, and checks that a caller is refused manager-only actions.
// Run: npm run test:smoke   (BASE_URL, SMOKE_SLUG and the SMOKE_* logins can be overridden)
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.SMOKE_OWNER_EMAIL ?? "owner@example.test", password: process.env.SMOKE_OWNER_PASSWORD ?? "local-test-owner-1" };
const CALLER = { email: process.env.SMOKE_CALLER_EMAIL ?? "caller@example.test", password: process.env.SMOKE_CALLER_PASSWORD ?? "local-test-caller-1" };

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error("The smoke test signs in with local test accounts, so it only runs against localhost.");
  process.exit(1);
}

let failures = 0;
const ok = (label: string) => console.log(`  ok    ${label}`);
const fail = (label: string, why: string) => {
  failures++;
  console.log(`  FAIL  ${label}: ${why}`);
};
function expect(cond: boolean, pass: string, label: string, why: string) {
  if (cond) ok(pass);
  else fail(label, why);
}

async function signIn(who: { email: string; password: string }) {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify(who),
  });
  if (!res.ok) throw new Error(`Sign-in failed for ${who.email} (${res.status}). Are the local test accounts in the database?`);
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

async function get(cookie: string, path: string) {
  return fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
}

async function page(cookie: string, path: string) {
  const res = await get(cookie, path);
  const html = await res.text();
  if (res.status !== 200) return fail(path, `status ${res.status}`);
  if (/Internal Server Error|Application error|Unhandled Runtime Error/.test(html)) return fail(path, "error text in the page");
  ok(path);
}

async function api(cookie: string, path: string, expect = 200, init: RequestInit = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, { ...init, headers: { cookie, "content-type": "application/json", ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => null);
  if (res.status !== expect) {
    fail(`${init.method ?? "GET"} ${path}`, `status ${res.status}, expected ${expect}${body?.error ? ` (${body.error})` : ""}`);
    return null;
  }
  ok(`${init.method ?? "GET"} ${path} → ${res.status}`);
  return body;
}

console.log(`Smoke test against ${BASE}\n`);
const owner = await signIn(OWNER);
const workspaces = (await api(owner, "/workspaces")) as { slug: string }[] | null;
const slug = process.env.SMOKE_SLUG ?? workspaces?.[0]?.slug;
if (!slug) throw new Error("No workspace found for the owner.");
const ws = `/workspaces/${slug}`;

console.log("\nAPI (owner)");
const spec = await api(owner, "/openapi.json");
const leads = ((await api(owner, `${ws}/leads`)) ?? []) as { id: string }[];
const campaigns = ((await api(owner, `${ws}/campaigns`)) ?? []) as { id: string }[];
for (const p of ["/playbook", "/playbook/versions/latest", "/sources", "/deals", "/mailboxes", "/calls", "/replies", "/replies?status=handled", "/reports"]) await api(owner, ws + p);
if (leads[0]) {
  await api(owner, `${ws}/leads/${leads[0].id}`);
  await api(owner, `${ws}/leads/${leads[0].id}/facts`);
}
for (const c of campaigns.slice(0, 3)) {
  for (const p of ["", "/map", "/revisions", "/drafts", "/sending", "/outreach"]) await api(owner, `${ws}/campaigns/${c.id}${p}`);
}
await api(owner, `${ws}/leads?status=nonsense`, 400);
await api(owner, `${ws}/campaigns/does-not-exist`, 404);
await api(owner, `/workspaces/not-a-real-workspace/leads`, 404);
if (spec) {
  // Every route file under src/app/api/v1 must be documented in Swagger.
  const { readdirSync } = await import("node:fs");
  const documented = new Set(Object.keys((spec as { paths: object }).paths));
  const routes = (readdirSync("src/app/api/v1", { recursive: true }) as string[])
    .filter((f) => f.replaceAll("\\", "/").endsWith("/route.ts"))
    .map((f) => "/" + f.replaceAll("\\", "/").replace(/\/route\.ts$/, "").replace(/\[(\w+)\]/g, "{$1}"))
    .filter((r) => r !== "/openapi.json");
  const missing = routes.filter((r) => !documented.has(r.replace(/\{(?!slug|draftId)\w+\}/g, "{id}")));
  expect(missing.length === 0, `OpenAPI documents all ${routes.length} API routes`, "OpenAPI", `undocumented: ${missing.join(", ")}`);
}

console.log("\nPages (owner)");
const app = await get(owner, "/app");
expect(app.status === 307 && (app.headers.get("location") ?? "").includes("/w/"), "/app opens the workspace", "/app", `status ${app.status}`);
const pages = [
  ...["today", "board", "people", "people/new", "people/import", "pipeline", "inbox", "inbox?show=handled", "reports", "campaigns", "campaigns/new"].map((p) => `/w/${slug}/${p}`),
  ...["playbook", "playbook/sources", "playbook/interview", "playbook/offer", "playbook/voice"].map((p) => `/w/${slug}/${p}`),
  ...["settings/members", "settings/mailboxes", "settings/workspaces"].map((p) => `/w/${slug}/${p}`),
  ...(leads[0] ? [`/w/${slug}/people/${leads[0].id}`] : []),
  ...campaigns.slice(0, 3).flatMap((c) => [`/w/${slug}/campaigns/${c.id}`, `/w/${slug}/campaigns/${c.id}/review`, `/w/${slug}/campaigns/${c.id}/review?show=approved`]),
  "/docs/api",
];
for (const p of pages) await page(owner, p);

console.log("\nSigned out");
const anon = await get("", `/w/${slug}/board`);
expect(anon.status >= 300 && anon.status < 400, "workspace page redirects to sign-in", "signed-out page", `status ${anon.status}`);
const anonApi = await fetch(`${BASE}/api/v1${ws}/leads`);
expect(anonApi.status === 401, "API refuses signed-out requests (401)", "signed-out API", `status ${anonApi.status}`);
const tick = await fetch(`${BASE}/api/internal/tick`);
expect(tick.status === 401, "sequence tick refuses requests without the secret (401)", "tick", `status ${tick.status}`);
const missing = await get(owner, `/w/${slug}/not-a-page`);
expect(missing.status === 404, "unknown workspace page is a 404", "unknown page", `status ${missing.status}`);
const badUnsub = await fetch(`${BASE}/api/unsubscribe/forged.token`, { method: "POST" });
expect(badUnsub.status === 404, "forged unsubscribe link refused (404)", "unsubscribe", `status ${badUnsub.status}`);

console.log("\nRoles (caller)");
try {
  const caller = await signIn(CALLER);
  const callerWs = ((await api(caller, "/workspaces")) ?? []) as { slug: string }[];
  if (!callerWs.some((w) => w.slug === slug)) {
    console.log(`  skip  the caller isn't a member of ${slug}`);
  } else {
    await api(caller, `${ws}/calls`);
    await page(caller, `/w/${slug}/today`);
    await api(caller, `${ws}/mailboxes`, 403, { method: "POST", body: JSON.stringify({}) });
    await page(caller, `/w/${slug}/inbox`);
    await page(caller, `/w/${slug}/reports`);
    if (campaigns[0]) {
      await api(caller, `${ws}/campaigns/${campaigns[0].id}/launch`, 403, { method: "POST", body: "{}" });
      await api(caller, `${ws}/campaigns/${campaigns[0].id}/pause`, 403, { method: "POST", body: "{}" });
      await api(caller, `${ws}/campaigns/${campaigns[0].id}/drafts/x`, 403, { method: "PATCH", body: JSON.stringify({ action: "approve" }) });
    }
  }
} catch (e) {
  console.log(`  skip  ${(e as Error).message}`);
}

console.log(failures ? `\n${failures} failed.` : "\nAll passed.");
process.exit(failures ? 1 : 0);
