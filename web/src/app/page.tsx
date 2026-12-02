import { ButtonLink } from "@/components/ui/button";
import { Mark, MarginNote } from "@/components/ui/mark";
import { Wordmark } from "@/components/ui/misc";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Wordmark />
        <div className="flex gap-2">
          <ButtonLink href="/sign-in" variant="ghost">
            Sign in
          </ButtonLink>
          <ButtonLink href="/sign-up">Create account</ButtonLink>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-5 py-16 sm:px-8">
        <h1 className="max-w-[16ch] font-display text-[clamp(40px,7vw,76px)] leading-[0.95] font-extrabold tracking-[-0.04em]">
          Reach the right people, with a reason <Mark tilt={-1.5}>why now</Mark>.
        </h1>
        <p className="max-w-[56ch] text-lg text-ink-soft">
          It finds and researches your leads, writes personalized emails, sends them with follow-ups, and handles the
          replies until a meeting is booked. Your callers can work the same list, with a brief for every call. Everything
          lives in one CRM, with a workspace for each client.
        </p>
        <MarginNote className="text-xl">Built for agencies that run outbound for their clients, and the teams they serve.</MarginNote>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/sign-up" size="lg">
            Create your account
          </ButtonLink>
          <ButtonLink href="/sign-in" variant="secondary" size="lg">
            Sign in
          </ButtonLink>
        </div>
      </main>
    </div>
  );
}
