import "server-only";
import type { Draft } from "@/lib/drafts/service";
import { iso } from "./http";

/** A draft as the API returns it. */
export function draftJson(d: Draft) {
  return {
    id: d.id,
    leadId: d.personId,
    stepId: d.stepId,
    channel: d.channel,
    subject: d.subject,
    body: d.body,
    status: d.status,
    checks: d.checks,
    edited: d.body !== d.originalBody || d.subject !== d.originalSubject,
    autoApproved: d.autoApproved === 1,
    factIds: d.factIds,
    model: d.model,
    createdAt: iso(d.createdAt),
    reviewedAt: iso(d.reviewedAt),
  };
}
