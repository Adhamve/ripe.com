import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { lookupUnsubscribe, unsubscribe } from "@/lib/sending/unsubscribe";
import { refresh } from "next/cache";

export const metadata: Metadata = { title: { absolute: "Unsubscribe" }, robots: { index: false } };
export const instant = false; // reads the link's token

// The person who got the email doesn't know our product, so this page shows the sender, not our brand.
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await lookupUnsubscribe(token);

  async function confirm() {
    "use server";
    await unsubscribe(token, "page");
    refresh();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-[440px] flex-col gap-4 rounded-2xl border border-line bg-paper p-6 sm:p-8">
        {!row ? (
          <>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">This link isn&apos;t valid</h1>
            <p className="text-ink-soft">It may have been copied incompletely. Reply to the email and ask to be removed, and they will take you off their list.</p>
          </>
        ) : row.p.unsubscribedAt ? (
          <>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">You&apos;re unsubscribed</h1>
            <p className="text-ink-soft">
              You won&apos;t get more emails from {row.workspaceName}
              {row.p.email ? ` at ${row.p.email}` : ""}.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Unsubscribe?</h1>
            <p className="text-ink-soft">
              Stop emails from {row.fromName ? `${row.fromName} at ` : ""}
              {row.workspaceName}
              {row.p.email ? ` to ${row.p.email}` : ""}.
            </p>
            <form action={confirm}>
              <Button type="submit">Unsubscribe</Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
