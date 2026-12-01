"use server";

import { and, count, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { activity, fact, person } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getWorkspaceContext } from "@/lib/dal";
import { isLeadStatus } from "@/lib/lead-status";
import { can, INVITABLE_ROLES, type RoleName } from "@/lib/permissions";
import { SAMPLE_LEADS } from "@/lib/sample-leads";
import { createWorkspace } from "@/lib/workspaces";

function str(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function messageOf(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "body" in error) {
    const body = (error as { body?: { message?: string } }).body;
    if (body?.message) return body.message;
  }
  return fallback;
}

export async function updateLeadStatus(formData: FormData) {
  const ctx = await getWorkspaceContext(str(formData, "slug"));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("You can't change leads in this workspace.");
  const personId = str(formData, "personId");
  const status = str(formData, "status");
  if (!isLeadStatus(status)) throw new Error("Unknown status.");

  const [current] = await db
    .select({ status: person.status })
    .from(person)
    .where(and(eq(person.id, personId), eq(person.workspaceId, ctx.workspace.id)))
    .limit(1);
  if (!current || current.status === status) return;

  await db.transaction(async (tx) => {
    await tx.update(person).set({ status }).where(eq(person.id, personId));
    await tx.insert(activity).values({
      workspaceId: ctx.workspace.id,
      personId,
      actorId: ctx.user.id,
      type: "status_change",
      outcome: status,
      metadata: { from: current.status, to: status },
    });
  });
  refresh();
}

export async function addSampleLeads(formData: FormData) {
  const ctx = await getWorkspaceContext(str(formData, "slug"));
  if (!can(ctx.role, { lead: ["create"] })) throw new Error("You can't add leads in this workspace.");
  const [{ value: existing }] = await db
    .select({ value: count() })
    .from(person)
    .where(eq(person.workspaceId, ctx.workspace.id));
  if (existing > 0) return;

  await db.transaction(async (tx) => {
    for (const lead of SAMPLE_LEADS) {
      const [row] = await tx
        .insert(person)
        .values({
          workspaceId: ctx.workspace.id,
          kind: "homeowner",
          firstName: lead.firstName,
          lastName: lead.lastName,
          phone: lead.phone,
          street: lead.street,
          city: lead.city,
          region: "TX",
          country: "US",
          status: lead.status,
          fitScore: lead.fitScore,
          whyNow: lead.whyNow,
          nextStep: lead.nextStep,
          ownerId: ctx.user.id,
          source: "sample",
        })
        .returning({ id: person.id });
      await tx.insert(fact).values(
        lead.facts.map((f) => ({
          workspaceId: ctx.workspace.id,
          personId: row.id,
          statement: f.statement,
          sourceLabel: f.sourceLabel,
          status: "sourced" as const,
        })),
      );
    }
  });
  refresh();
}

export type FormState = { error?: string; fields?: Record<string, string>; ok?: string; link?: string } | undefined;

export async function createLead(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = str(formData, "slug");
  const ctx = await getWorkspaceContext(slug);
  if (!can(ctx.role, { lead: ["create"] })) return { error: "You can't add leads in this workspace." };

  const kind = formData.get("kind") === "homeowner" ? "homeowner" : "business_contact";
  const firstName = str(formData, "firstName");
  const email = str(formData, "email");
  const fields: Record<string, string> = {};
  if (!firstName) fields.firstName = "Enter a first name.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "That email doesn't look right.";
  if (Object.keys(fields).length) return { fields };

  await db.insert(person).values({
    workspaceId: ctx.workspace.id,
    kind,
    firstName,
    lastName: str(formData, "lastName") || null,
    title: str(formData, "title") || null,
    email: email || null,
    phone: str(formData, "phone") || null,
    street: str(formData, "street") || null,
    city: str(formData, "city") || null,
    whyNow: str(formData, "whyNow") || null,
    status: "call_today",
    ownerId: ctx.user.id,
    source: "manual",
  });
  redirect(`/w/${slug}/board`);
}

export async function inviteMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext(str(formData, "slug"));
  if (!can(ctx.role, { invitation: ["create"] })) return { error: "Only owners and managers can invite people." };
  if (ctx.org.plan !== "team") return { error: "Inviting teammates needs the Team plan." };

  const email = str(formData, "email").toLowerCase();
  const role = str(formData, "role") as RoleName;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { fields: { email: "Enter a valid email address." } };
  if (!INVITABLE_ROLES.includes(role)) return { fields: { role: "Choose a role." } };

  try {
    const invitation = await auth.api.createInvitation({
      body: { email, role, organizationId: ctx.org.id },
      headers: await headers(),
    });
    refresh();
    const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    return { ok: `Invite ready for ${email}.`, link: `${base}/invite/${invitation.id}` };
  } catch (error) {
    return { error: messageOf(error, "We couldn't create that invite. Try again.") };
  }
}

export async function cancelInvite(formData: FormData) {
  const ctx = await getWorkspaceContext(str(formData, "slug"));
  if (!can(ctx.role, { invitation: ["cancel"] })) throw new Error("You can't cancel invites.");
  await auth.api.cancelInvitation({
    body: { invitationId: str(formData, "invitationId") },
    headers: await headers(),
  });
  refresh();
}

export async function createClientWorkspace(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext(str(formData, "slug"));
  if (ctx.org.plan !== "team") return { error: "Client workspaces need the Team plan." };
  if (!can(ctx.role, { workspace: ["create"] })) return { error: "Only owners and managers can add clients." };
  const name = str(formData, "name");
  if (name.length < 2) return { fields: { name: "Enter the client's name." } };
  const ws = await createWorkspace(ctx.org.id, name, str(formData, "industry") || null);
  redirect(`/w/${ws.slug}/board`);
}
