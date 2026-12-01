"use client";

import { useActionState } from "react";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { INVITABLE_ROLES, ROLE_INFO } from "@/lib/permissions";
import { inviteMember, type FormState } from "../../actions";

export function InviteForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteMember, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] sm:items-end">
        <Field label="Email" htmlFor="invite-email" error={state?.fields?.email}>
          <Input id="invite-email" name="email" type="email" required autoComplete="off" placeholder="sam@agency.com" />
        </Field>
        <Field label="Role" htmlFor="invite-role" error={state?.fields?.role}>
          <Select id="invite-role" name="role" defaultValue="caller">
            {INVITABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_INFO[r].label}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create invite"}
        </Button>
      </div>
      <FormError message={state?.error} />
      {state?.link ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-hl-yellow-soft px-3.5 py-3">
          <span className="text-sm font-semibold">{state.ok}</span>
          <code className="min-w-0 flex-1 truncate text-xs text-ink-soft">{state.link}</code>
          <CopyButton value={state.link} />
        </div>
      ) : null}
      <p className="text-[13px] text-muted">
        Invite emails aren&apos;t set up yet, so share the link yourself. It works for 7 days, for that email only.
      </p>
    </form>
  );
}
