"use server";

import { refresh } from "next/cache";
import { getWorkspaceContext } from "@/lib/dal";
import { getReply, markHandled, sendAnswer, setIntent } from "@/lib/inbox/service";
import { INTENTS, type Intent } from "@/lib/inbox/triage";
import { can } from "@/lib/permissions";
import type { ActionState } from "../playbook/actions";

async function load(fd: FormData) {
  const ctx = await getWorkspaceContext(String(fd.get("slug") ?? ""));
  if (!can(ctx.role, { lead: ["update"] })) throw new Error("Your role can't answer replies.");
  const r = await getReply(ctx.workspace.id, String(fd.get("replyId") ?? ""));
  if (!r) throw new Error("Reply not found.");
  return { ctx, r };
}

export async function sendAnswerAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let ctx, r;
  try {
    ({ ctx, r } = await load(fd));
  } catch (e) {
    return { error: (e as Error).message };
  }
  const result = await sendAnswer(r, String(fd.get("body") ?? ""), ctx.user.id);
  if ("error" in result) return { error: result.error };
  refresh();
  return { ok: "Sent." };
}

export async function handledAction(fd: FormData) {
  const { ctx, r } = await load(fd);
  await markHandled(r, ctx.user.id, fd.get("handled") !== "no");
  refresh();
}

export async function intentAction(fd: FormData) {
  const { r } = await load(fd);
  const intent = String(fd.get("intent") ?? "") as Intent;
  if (intent in INTENTS) await setIntent(r, intent);
  refresh();
}
