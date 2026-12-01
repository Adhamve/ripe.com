import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";

export const instant = false; // depends on the signed-in user

// Screens that arrive in later phases of the build plan.
const SECTIONS: Record<string, { title: string; phase: string; body: string }> = {
  today: { title: "Today", phase: "Phase 5", body: "Your call queue for the day: who to call next, with the brief on screen and one-click outcomes." },
  pipeline: { title: "Pipeline", phase: "Phase 3", body: "Deals moving from new lead to booked to won, as a board you can drag between stages." },
  inbox: { title: "Inbox", phase: "Phase 6", body: "Every reply from every campaign, sorted by intent, with drafted answers." },
  campaigns: { title: "Campaigns", phase: "Phase 2", body: "Plan a campaign with the AI and watch the live map update as you change it." },
  reports: { title: "Reports", phase: "Phase 6", body: "Calls, connects, meetings and wins by caller, by client and by campaign." },
};

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: SECTIONS[section]?.title ?? "Not found" };
}

export default async function SectionPage({ params }: { params: Promise<{ slug: string; section: string }> }) {
  const { slug, section } = await params;
  const info = SECTIONS[section];
  if (!info) notFound();
  await getWorkspaceContext(slug);

  return (
    <>
      <PageHeader title={info.title} note={<MarginNote>Coming in {info.phase} of the build plan.</MarginNote>} />
      <EmptyState title="Not built yet" body={info.body} />
    </>
  );
}
