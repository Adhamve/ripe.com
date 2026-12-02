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
        <h1 className="max-w-[17ch] font-display text-[clamp(40px,7vw,76px)] leading-[0.95] font-extrabold tracking-[-0.04em]">
          It works every lead. You step in when it&apos;s <Mark tilt={-1.5}>ripe</Mark>.
        </h1>
        <p className="max-w-[58ch] text-lg text-ink-soft">
          Teach it your product once. It finds the right people, writes to them, follows up and answers their replies,
          on its own. Every step lands in a live CRM, so you can take over any lead, at any stage, the moment you want to.
        </p>
        <ul className="flex max-w-[58ch] flex-wrap gap-x-5 gap-y-1 text-[15px] font-semibold">
          <li>Finds leads</li>
          <li>Researches each one</li>
          <li>Writes and follows up</li>
          <li>Sorts the replies</li>
          <li className="text-ballpoint">You take over anytime</li>
        </ul>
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
