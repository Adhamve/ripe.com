import { z } from "zod";
import type { PlaybookSnapshot } from "./defaults";
import { offeringsOf } from "./defaults";
import { CampaignPlanSchema, type CampaignPlan } from "./plan";

export const CampaignAiSchema = z.object({
  plan: CampaignPlanSchema,
  reply: z.string().max(600),
});

export const CAMPAIGN_AI_SYSTEM = `You edit an outbound sales campaign plan for a team. You get the current plan as JSON and a request in plain words.

Return the complete updated plan, changing only what the request asks for, plus a one or two sentence reply that says what you changed.

Rules:
- Keep every field. Keep the ids of steps you don't change; give new steps short new ids such as e5 or c3.
- Email is the main channel. "call" steps are made by human callers, never by an AI voice.
- Only include steps for channels that are on. Homeowners can't be reached on LinkedIn.
- Step branches: use "always" unless LinkedIn is on. With LinkedIn, steps after a connect request are "if_accepted", and the email fallback is "if_not_accepted".
- Days count from the start of the sequence. The first step is day 0.
- If the request is unclear or impossible, return the plan unchanged and say why in the reply.`;

export function campaignAiPrompt(plan: CampaignPlan, playbook: PlaybookSnapshot | null, request: string) {
  const offerings = playbook ? offeringsOf(playbook) : [];
  return [
    `Current plan:\n${JSON.stringify(plan, null, 2)}`,
    offerings.length ? `Offerings in the playbook: ${offerings.join(", ")}` : "",
    `Request: ${request}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
