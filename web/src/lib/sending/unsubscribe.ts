import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activity, mailbox, outreach, person, workspace } from "@/db/schema";
import { verifyToken } from "@/lib/secret-box";
import { stopSequences } from "./runner";

/** Who an unsubscribe link belongs to, or null when the link is broken or forged. */
export async function lookupUnsubscribe(token: string) {
  const outreachId = verifyToken(decodeURIComponent(token));
  if (!outreachId) return null;
  const [row] = await db
    .select({ o: outreach, p: person, workspaceName: workspace.name, fromName: mailbox.fromName })
    .from(outreach)
    .innerJoin(person, eq(outreach.personId, person.id))
    .innerJoin(workspace, eq(outreach.workspaceId, workspace.id))
    .leftJoin(mailbox, eq(outreach.mailboxId, mailbox.id))
    .where(eq(outreach.id, outreachId));
  return row ?? null;
}

/** Unsubscribe a person: no more email from this workspace, every running sequence stops. Safe to repeat. */
export async function unsubscribe(token: string, via: "page" | "one-click") {
  const row = await lookupUnsubscribe(token);
  if (!row) return null;
  if (!row.p.unsubscribedAt) {
    await db.update(person).set({ unsubscribedAt: new Date() }).where(eq(person.id, row.p.id));
    await stopSequences(row.p.id, "unsubscribed");
    await db.insert(activity).values({
      workspaceId: row.o.workspaceId,
      personId: row.p.id,
      type: "email",
      outcome: "unsubscribed",
      body: via === "one-click" ? "Unsubscribed from their email app." : "Unsubscribed from the link in an email.",
      metadata: { campaignId: row.o.campaignId, outreachId: row.o.id },
    });
  }
  return row;
}
