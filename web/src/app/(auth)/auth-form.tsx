"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/app";
}

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const result =
      mode === "sign-up"
        ? await authClient.signUp.email({ name: String(form.get("name") ?? "").trim(), email, password })
        : await authClient.signIn.email({ email, password });
    if (result.error) {
      setPending(false);
      setError(
        result.error.status === 401
          ? "That email and password don't match. Try again or create an account."
          : (result.error.message ?? "Something went wrong. Try again."),
      );
      return;
    }
    router.push(next);
    router.refresh();
  }

  const isSignUp = mode === "sign-up";
  const switchHref = `${isSignUp ? "/sign-in" : "/sign-up"}${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
          {isSignUp ? "Create your account" : "Welcome back"}
        </h1>
        <p className="text-[15px] text-muted">
          {isSignUp ? "It takes a minute. You'll set up your company or agency next." : "Sign in to pick up where you left off."}
        </p>
      </div>
      {isSignUp ? (
        <Field label="Your name" htmlFor="name">
          <Input id="name" name="name" autoComplete="name" required minLength={2} />
        </Field>
      ) : null}
      <Field label="Work email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={params.get("email") ?? undefined}
        />
      </Field>
      <Field label="Password" htmlFor="password" hint={isSignUp ? "At least 8 characters." : undefined}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          required
          minLength={8}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? (isSignUp ? "Creating account…" : "Signing in…") : isSignUp ? "Create account" : "Sign in"}
      </Button>
      <p className="text-center text-sm text-muted">
        {isSignUp ? "Already have an account? " : "New here? "}
        <Link href={switchHref} className="font-semibold text-ballpoint hover:underline">
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
