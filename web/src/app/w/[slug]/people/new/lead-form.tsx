"use client";

import { useActionState, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input, Textarea } from "@/components/ui/field";
import { createLead, type FormState } from "../../actions";

export function LeadForm({ slug }: { slug: string }) {
  const [kind, setKind] = useState<"homeowner" | "business_contact">("homeowner");
  const [state, action, pending] = useActionState<FormState, FormData>(createLead, undefined);
  const home = kind === "homeowner";

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-semibold">Who is this?</legend>
        {(
          [
            ["homeowner", "Homeowner"],
            ["business_contact", "Business contact"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-3.5 text-[15px] ${
              kind === value ? "border-ink bg-hl-yellow-soft font-semibold" : "border-line-strong"
            }`}
          >
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
              className="size-4 accent-ballpoint"
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="firstName" error={state?.fields?.firstName}>
          <Input id="firstName" name="firstName" required autoComplete="off" />
        </Field>
        <Field label="Last name" htmlFor="lastName">
          <Input id="lastName" name="lastName" autoComplete="off" />
        </Field>
        <Field label="Phone" htmlFor="phone">
          <Input id="phone" name="phone" type="tel" autoComplete="off" />
        </Field>
        <Field label="Email" htmlFor="email" error={state?.fields?.email}>
          <Input id="email" name="email" type="email" autoComplete="off" />
        </Field>
        {home ? (
          <>
            <Field label="Street" htmlFor="street">
              <Input id="street" name="street" autoComplete="off" />
            </Field>
            <Field label="City" htmlFor="city">
              <Input id="city" name="city" autoComplete="off" />
            </Field>
          </>
        ) : (
          <Field label="Job title" htmlFor="title">
            <Input id="title" name="title" autoComplete="off" />
          </Field>
        )}
      </div>

      <Field
        label="Why call now? (optional)"
        htmlFor="whyNow"
        hint="One line your caller will see, like a recent storm, a new owner, or a referral. Research will fill this in later."
      >
        <Textarea id="whyNow" name="whyNow" rows={2} />
      </Field>

      <FormError message={state?.error} />
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to call board"}
        </Button>
        <ButtonLink href={`/w/${slug}/board`} variant="ghost">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
