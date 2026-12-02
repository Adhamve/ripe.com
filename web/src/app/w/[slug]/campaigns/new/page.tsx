import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Input, Label } from "@/components/ui/field";
import { MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { latestPlaybook } from "@/lib/campaigns/service";
import { ActionForm } from "../../playbook/action-form";
import { createCampaignAction } from "../actions";

export const metadata: Metadata = { title: "New campaign" };
export const instant = false; // depends on the signed-in user

export default async function NewCampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  if (!can(ctx.role, { campaign: ["create"] })) notFound();
  const pb = await latestPlaybook(ctx.workspace.id);
  if (!pb) redirect(`/w/${slug}/campaigns`);

  return (
    <>
      <PageHeader title="New campaign" note={<MarginNote>Built on playbook version {pb.version}. You can change everything after.</MarginNote>} />
      <Panel className="max-w-[640px] p-6">
        <ActionForm action={createCampaignAction} slug={slug} submitLabel="Create the plan" pendingLabel="Creating…">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required placeholder="e.g. Hail season, Plano" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="goal">Goal</Label>
            <Input id="goal" name="goal" required placeholder="e.g. Book 10 inspections in 6 weeks" />
            <p className="text-[13px] text-muted">Say what counts as success and by when. A number here becomes the meeting goal.</p>
          </div>
        </ActionForm>
      </Panel>
    </>
  );
}
