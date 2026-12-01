"use client";

import { useOptimistic, useTransition } from "react";
import { markColorClass } from "@/components/ui/mark";
import { LEAD_STATUSES, STATUS_INFO, type LeadStatus } from "@/lib/lead-status";
import { updateLeadStatus } from "../actions";

/** A highlighter mark that is also a native select, so it stays keyboard and screen-reader friendly. */
export function StatusSelect({
  slug,
  personId,
  status,
  name,
  disabled,
  tilt,
}: {
  slug: string;
  personId: string;
  status: LeadStatus;
  name: string;
  disabled?: boolean;
  tilt: number;
}) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const info = STATUS_INFO[optimistic];

  function onChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value as LeadStatus;
    const data = new FormData();
    data.set("slug", slug);
    data.set("personId", personId);
    data.set("status", next);
    startTransition(async () => {
      setOptimistic(next);
      await updateLeadStatus(data);
    });
  }

  return (
    <select
      aria-label={`Status for ${name}`}
      value={optimistic}
      onChange={onChange}
      disabled={disabled}
      className={`max-w-full cursor-pointer appearance-none rounded-mark border-0 px-2.5 py-1 text-[13px] font-bold text-ink disabled:cursor-default ${markColorClass(
        info.color,
      )} ${pending ? "opacity-70" : ""}`}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      {LEAD_STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_INFO[s].label}
        </option>
      ))}
    </select>
  );
}
