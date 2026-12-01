import type { MarkColor } from "@/components/ui/mark";

export const LEAD_STATUSES = ["new", "call_today", "no_answer", "call_back", "booked", "not_interested"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

// One color per status, everywhere in the product.
export const STATUS_INFO: Record<LeadStatus, { label: string; color: MarkColor }> = {
  new: { label: "New", color: "gray" },
  call_today: { label: "Call today", color: "yellow" },
  no_answer: { label: "No answer", color: "orange" },
  call_back: { label: "Call back", color: "blue" },
  booked: { label: "Booked", color: "green" },
  not_interested: { label: "Not interested", color: "pink" },
};

export const BOARD_GROUPS: {
  key: string;
  label: string;
  summary: string;
  color: MarkColor;
  statuses: LeadStatus[];
}[] = [
  { key: "call", label: "Call now", summary: "to call", color: "yellow", statuses: ["call_today", "new"] },
  { key: "waiting", label: "Waiting", summary: "waiting", color: "orange", statuses: ["no_answer", "call_back"] },
  { key: "done", label: "Done", summary: "done", color: "green", statuses: ["booked", "not_interested"] },
];

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}
