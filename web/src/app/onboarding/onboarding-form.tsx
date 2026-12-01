"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import { Mark } from "@/components/ui/mark";
import { completeOnboarding, type OnboardingState } from "./actions";

const PLANS = [
  {
    value: "team",
    title: "Team",
    mark: "yellow" as const,
    body: "An agency or sales team. Several people, roles, and one workspace per client.",
  },
  {
    value: "individual",
    title: "Individual",
    mark: "blue" as const,
    body: "Just you, selling for your own company. One workspace.",
  },
];

export function OnboardingForm() {
  const [plan, setPlan] = useState<"team" | "individual">("team");
  const [state, action, pending] = useActionState<OnboardingState, FormData>(completeOnboarding, undefined);
  const isTeam = plan === "team";

  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-semibold">How will you use it?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {PLANS.map((p) => {
            const checked = plan === p.value;
            return (
              <label
                key={p.value}
                className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors ${
                  checked ? "border-ink bg-hl-yellow-soft" : "border-line-strong bg-paper hover:bg-desk"
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="plan"
                    value={p.value}
                    checked={checked}
                    onChange={() => setPlan(p.value as "team" | "individual")}
                    className="size-4 accent-ballpoint"
                  />
                  <Mark color={p.mark} className="font-display text-lg font-extrabold">
                    {p.title}
                  </Mark>
                </span>
                <span className="text-sm text-ink-soft">{p.body}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field
        label={isTeam ? "Agency or team name" : "Company name"}
        htmlFor="accountName"
        error={state?.fields?.accountName}
      >
        <Input id="accountName" name="accountName" required minLength={2} autoComplete="organization" />
      </Field>

      {isTeam ? (
        <Field
          label="Your first client"
          htmlFor="workspaceName"
          hint="Each client gets its own workspace with its own leads, playbook and reports. You can add more later."
          error={state?.fields?.workspaceName}
        >
          <Input id="workspaceName" name="workspaceName" required minLength={2} placeholder="e.g. Summit Roofing" />
        </Field>
      ) : null}

      <Field label="Industry (optional)" htmlFor="industry" hint="Helps us suggest the right lead sources later.">
        <Input id="industry" name="industry" placeholder={isTeam ? "e.g. Roofing" : "e.g. B2B software"} />
      </Field>

      <FormError message={state?.error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Setting things up…" : isTeam ? "Create agency and first client" : "Create my workspace"}
      </Button>
    </form>
  );
}
