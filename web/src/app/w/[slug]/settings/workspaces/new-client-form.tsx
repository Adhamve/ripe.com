"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import { createClientWorkspace, type FormState } from "../../actions";

export function NewClientForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createClientWorkspace, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-end">
        <Field label="Client name" htmlFor="client-name" error={state?.fields?.name}>
          <Input id="client-name" name="name" required minLength={2} placeholder="e.g. Lone Star Roofing" />
        </Field>
        <Field label="Industry (optional)" htmlFor="client-industry">
          <Input id="client-industry" name="industry" placeholder="e.g. Roofing" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add client"}
        </Button>
      </div>
      <FormError message={state?.error} />
    </form>
  );
}
