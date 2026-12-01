import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="font-display font-extrabold tracking-[-0.04em] leading-none" style={{ fontSize: size }}>
      {APP_NAME}
      <span className="text-ballpoint">.</span>
    </span>
  );
}

export function Avatar({ name, size = 30 }: { name: string | null | undefined; size?: number }) {
  const initials = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      title={name ?? undefined}
      className="inline-grid shrink-0 place-items-center rounded-full bg-ballpoint-soft text-[11px] font-bold text-ballpoint"
      style={{ width: size, height: size }}
    >
      {initials || "?"}
    </span>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="text-xs font-bold tracking-[0.1em] text-muted uppercase">{children}</span>;
}

export function PageHeader({
  title,
  note,
  actions,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.035em]">{title}</h1>
        {note}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-line bg-paper ${className}`}>{children}</div>;
}

export function EmptyState({
  title,
  body,
  actions,
}: {
  title: string;
  body: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Panel className="flex flex-col items-start gap-3 px-6 py-8">
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
      <div className="max-w-[60ch] text-[15px] text-ink-soft">{body}</div>
      {actions ? <div className="mt-1 flex flex-wrap gap-2.5">{actions}</div> : null}
    </Panel>
  );
}
