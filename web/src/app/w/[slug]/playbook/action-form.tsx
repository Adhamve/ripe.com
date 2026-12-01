"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "./actions";

/** A form for a long-running server action, with a pending label and the result underneath. */
export function ActionForm({
  action,
  slug,
  submitLabel,
  pendingLabel,
  pendingNote,
  variant = "primary",
  disabled,
  className = "",
  children,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  slug: string;
  submitLabel: string;
  pendingLabel: string;
  pendingNote?: string;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  return (
    <form action={formAction} className={`flex flex-col gap-3 ${className}`}>
      <input type="hidden" name="slug" value={slug} />
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} disabled={pending || disabled}>
          {pending ? pendingLabel : submitLabel}
        </Button>
        {pending && pendingNote ? <span className="text-sm text-muted">{pendingNote}</span> : null}
      </div>
      {state?.ok ? (
        <p role="status" className="rounded-[10px] bg-hl-yellow-soft px-3 py-2 text-sm font-medium">
          {state.ok}
        </p>
      ) : null}
      {state?.error ? (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.details?.length ? (
        <ul className="list-disc pl-5 text-[13px] text-muted">
          {state.details.slice(0, 6).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
