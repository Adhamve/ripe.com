"use client";

import { useState } from "react";
import type { MapNode } from "@/lib/campaigns/map";
import { STAGES } from "@/lib/campaigns/map";
import { SECTIONS } from "@/lib/playbook/registry";

const SECTION_NAME = Object.fromEntries(SECTIONS.map((s) => [s.key, s.title])) as Record<string, string>;

/** The live campaign map. New steps are green, changed ones amber, steps a newer playbook affects are blue. */
export function MapView({
  nodes,
  added,
  changed,
  affected,
}: {
  nodes: MapNode[];
  added: string[];
  changed: string[];
  affected: string[];
}) {
  const [focus, setFocus] = useState("");
  const addedSet = new Set(added);
  const changedSet = new Set(changed);
  const affectedSet = new Set(affected);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm border border-[#1b8a4c] bg-hl-green/50" /> New in the last change
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm border border-[#b7790a] bg-hl-orange/60" /> Changed
        </span>
        {affected.length ? (
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm border border-ballpoint bg-ballpoint-soft" /> Uses something the new playbook changed
          </span>
        ) : null}
        <label className="ml-auto flex items-center gap-2">
          <span className="text-muted">Show what uses</span>
          <select
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            className="min-h-9 rounded-lg border border-line-strong bg-paper px-2 text-[13px]"
          >
            <option value="">Nothing highlighted</option>
            {SECTIONS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[1060px] grid-cols-6 gap-2.5">
          {STAGES.map(([key, label], i) => (
            <div key={key} className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center gap-2 border-b-2 border-line pb-1.5">
                <span className="text-[11px] text-muted tabular-nums">{i + 1}</span>
                <b className="font-display text-[15px]">{label}</b>
                {i < STAGES.length - 1 ? <span aria-hidden="true" className="ml-auto text-muted">→</span> : null}
              </div>
              {nodes
                .filter((n) => n.stage === key)
                .map((n) => {
                  const hit = !focus || n.uses.includes(focus as never);
                  const tone = n.warn
                    ? "border-danger bg-danger-soft"
                    : addedSet.has(n.id)
                      ? "border-[#1b8a4c] bg-hl-green/35"
                      : changedSet.has(n.id)
                        ? "border-[#b7790a] bg-hl-orange/45"
                        : affectedSet.has(n.id)
                          ? "border-ballpoint bg-ballpoint-soft"
                          : "border-line bg-paper";
                  return (
                    <div
                      key={n.id}
                      className={`flex flex-col gap-1 rounded-lg border px-2.5 py-2 transition-opacity ${tone} ${hit ? "" : "opacity-30"} ${focus && hit ? "ring-2 ring-ballpoint/40" : ""}`}
                    >
                      {n.day || n.branch ? (
                        <span className="flex flex-wrap justify-between gap-1 text-[11px]">
                          {n.day ? <span className="font-semibold text-ballpoint">{n.day}</span> : null}
                          {n.branch ? <span className="text-muted">{n.branch}</span> : null}
                        </span>
                      ) : null}
                      <span className="text-[13.5px] leading-tight font-semibold">{n.title}</span>
                      <span className="text-[12.5px] leading-snug text-ink-soft">{n.detail}</span>
                      {n.uses.length ? (
                        <span className="mt-0.5 flex flex-wrap gap-1">
                          {n.uses.map((u) => (
                            <span key={u} className="rounded bg-desk px-1.5 text-[10.5px] text-muted">
                              {SECTION_NAME[u]}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              {key === "reach" ? <p className="text-[12px] text-muted">Any reply, opt-out or booking stops the sequence for that person.</p> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
