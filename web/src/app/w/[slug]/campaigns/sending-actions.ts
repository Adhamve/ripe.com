"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { getCampaign } from "@/lib/campaigns/service";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { launch, launchProblems, pause } from "@/lib/sending/campaigns";
import { kickSequences } from "@/lib/sending/runner";
import type { ActionState } from "../playbook/actions";

async function approver(fd: FormData) {
  const ctx = await getWorkspaceContext(String(fd.get("slug") ?? ""));
  if (!can(ctx.role, { campaign: ["approve"] })) throw new Error("Only owners and managers can start or pause sending.");
  const c = await getCampaign(ctx.workspace.id, String(fd.get("campaignId") ?? ""));
  if (!c) throw new Error("Campaign not found.");
  return { ctx, c };
}

export async function launchCampaign(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let c;
  try {
    ({ c } = await approver(fd));
  } catch (e) {
    return { error: (e as Error).message };
  }
  const mailboxId = String(fd.get("mailboxId") ?? "") || null;
  const problems = await launchProblems(c, mailboxId);
  if (problems.length) return { error: "Not ready to send yet:", details: problems };
  await launch(c, mailboxId);
  after(() => kickSequences());
  refresh();
  return { ok: "Sending. Approved emails go out as each step comes due; calls appear on the Today page." };
}

export async function pauseCampaign(fd: FormData) {
  const { c } = await approver(fd);
  await pause(c);
  refresh();
}
