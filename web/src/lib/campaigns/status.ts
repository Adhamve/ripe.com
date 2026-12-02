import type { MarkColor } from "@/components/ui/mark";

export const STATUS_MARK: Record<string, { label: string; color: MarkColor }> = {
  draft: { label: "Draft", color: "gray" },
  ready: { label: "Approved", color: "green" },
  active: { label: "Sending", color: "blue" },
  paused: { label: "Paused", color: "orange" },
  done: { label: "Finished", color: "gray" },
};
