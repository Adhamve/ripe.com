import { apiError, apiWorkspace, iso, json, readJson } from "@/lib/api/http";
import { MailboxCreateSchema } from "@/lib/api/schemas";
import { can } from "@/lib/permissions";
import { createMailbox, getMailbox, listMailboxes, publicMailbox, verifyMailbox } from "@/lib/sending/mailboxes";

type PublicMailbox = ReturnType<typeof publicMailbox>;
const shape = (m: PublicMailbox) => ({
  id: m.id,
  fromName: m.fromName,
  fromEmail: m.fromEmail,
  replyTo: m.replyTo,
  smtpHost: m.smtpHost,
  smtpPort: m.smtpPort,
  smtpSecure: m.smtpSecure,
  smtpUser: m.smtpUser,
  hasPassword: m.hasPassword,
  postalAddress: m.postalAddress,
  dailyLimit: m.dailyLimit,
  timezone: m.timezone,
  sendWindow: m.sendWindow,
  status: m.status,
  lastError: m.lastError,
  lastTestedAt: iso(m.lastTestedAt),
  readsReplies: m.readsReplies,
  imapHost: m.imapHost,
  imapError: m.imapError,
  lastSyncedAt: iso(m.lastSyncedAt),
});

/** GET /api/v1/workspaces/{slug}/mailboxes */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  return json((await listMailboxes(r.ctx.workspace.id)).map(shape));
}

/** POST /api/v1/workspaces/{slug}/mailboxes: connect and test a mailbox. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { workspace: ["update"] })) return apiError(403, "Only owners and managers can manage mailboxes.");
  const parsed = MailboxCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, `Invalid body: ${parsed.error.issues[0]?.message ?? ""}`.trim());
  const created = await createMailbox(r.ctx.workspace.id, r.ctx.userId, parsed.data);
  await verifyMailbox(created, r.ctx.userEmail);
  const fresh = await getMailbox(r.ctx.workspace.id, created.id);
  return json(shape(publicMailbox(fresh!)), 201);
}
