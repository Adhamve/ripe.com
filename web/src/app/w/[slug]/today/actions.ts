"use server";

import { refresh } from "next/cache";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { CALL_OUTCOME_KEYS, logCall, type CallOutcome } from "@/lib/sending/calls";

export async function logCallAction(fd: FormData) {
  const ctx = await getWorkspaceContext(String(fd.get("slug") ?? ""));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't log calls.");
  const outcome = String(fd.get("outcome") ?? "") as CallOutcome;
  if (!CALL_OUTCOME_KEYS.includes(outcome)) throw new Error("Pick an outcome.");
  await logCall({ workspaceId: ctx.workspace.id, outreachId: String(fd.get("outreachId") ?? ""), outcome, note: String(fd.get("note") ?? ""), userId: ctx.user.id });
  refresh();
}
