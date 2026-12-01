import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarginNote } from "@/components/ui/mark";
import { Wordmark } from "@/components/ui/misc";
import { getMemberships, listWorkspaces, requireSession } from "@/lib/dal";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up" };
export const instant = false;

export default async function OnboardingPage() {
  const session = await requireSession("/onboarding");
  for (const m of await getMemberships(session.user.id)) {
    const [first] = await listWorkspaces(m.organizationId);
    if (first) redirect(`/w/${first.slug}/board`);
  }

  const firstName = session.user.name.split(" ")[0];
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-12">
      <div className="flex w-full max-w-[560px] flex-col gap-8">
        <Wordmark size={30} />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-[34px] leading-tight font-extrabold tracking-[-0.035em]">
            Hi {firstName}, let&apos;s set you up.
          </h1>
          <MarginNote>Two quick answers now. The full orientation, where you teach it your business, comes next.</MarginNote>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-6 sm:p-8">
          <OnboardingForm />
        </div>
      </div>
    </div>
  );
}
