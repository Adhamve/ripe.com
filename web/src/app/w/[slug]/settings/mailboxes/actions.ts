"use server";

import { refresh } from "next/cache";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { createMailbox, deleteMailbox, getMailbox, mailboxFromForm, verifyMailbox } from "@/lib/sending/mailboxes";
import type { ActionState } from "../../playbook/actions";

async function manager(fd: FormData) {
  const ctx = await getWorkspaceContext(String(fd.get("slug") ?? ""));
  if (!can(ctx.role, { workspace: ["update"] })) throw new Error("Only owners and managers can manage mailboxes.");
  return ctx;
}

export async function addMailbox(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await manager(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const parsed = mailboxFromForm(fd);
  if (!parsed.success) return { error: "Check these fields:", details: parsed.error.issues.map((i) => i.message) };
  const m = await createMailbox(ctx.workspace.id, ctx.user.id, parsed.data);
  const error = await verifyMailbox(m, ctx.user.email);
  refresh();
  return error
    ? { error: `Saved, but the test failed: ${error}` }
    : { ok: `Connected. A test email went to ${ctx.user.email}.` };
}

/** One click in development: the local test mailbox (Mailpit) that catches every email. */
export async function addTestMailbox(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (process.env.NODE_ENV === "production") return { error: "The local test mailbox is for development only." };
  const ctx = await manager(fd);
  const m = await createMailbox(ctx.workspace.id, ctx.user.id, {
    fromName: `The ${ctx.workspace.name} team`,
    fromEmail: `outreach@${ctx.workspace.slug}.example.test`,
    replyTo: "",
    smtpHost: "localhost",
    smtpPort: 1025,
    smtpSecure: false,
    smtpUser: "",
    smtpPassword: "",
    postalAddress: "100 Test Street, Plano, TX 75023",
    dailyLimit: 50,
    timezone: "America/Chicago",
    sendWindow: "always",
  });
  const error = await verifyMailbox(m, ctx.user.email);
  refresh();
  return error ? { error: `Couldn't reach the test mailbox. Run npm run db:up first. (${error})` } : { ok: "Test mailbox connected. Open http://localhost:8025 to see what it receives." };
}

export async function retestMailbox(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await manager(fd);
  const m = await getMailbox(ctx.workspace.id, String(fd.get("mailboxId") ?? ""));
  if (!m) return { error: "Mailbox not found." };
  const error = await verifyMailbox(m, ctx.user.email);
  refresh();
  return error ? { error } : { ok: `Working. A test email went to ${ctx.user.email}.` };
}

export async function removeMailbox(fd: FormData) {
  const ctx = await manager(fd);
  await deleteMailbox(ctx.workspace.id, String(fd.get("mailboxId") ?? ""));
  refresh();
}
