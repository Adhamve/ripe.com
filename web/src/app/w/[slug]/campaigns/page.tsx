import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Mark, MarginNote } from "@/components/ui/mark";
import { STATUS_MARK } from "@/lib/campaigns/status";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { latestPlaybook, listCampaigns } from "@/lib/campaigns/service";

export const metadata: Metadata = { title: "Campaigns" };
export const instant = false; // depends on the signed-in user


export default async function CampaignsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const [campaigns, pb] = await Promise.all([listCampaigns(ctx.workspace.id), latestPlaybook(ctx.workspace.id)]);
  const canCreate = can(ctx.role, { campaign: ["create"] });
  const newButton = canCreate && pb ? <ButtonLink href={`/w/${slug}/campaigns/new`}>New campaign</ButtonLink> : null;

  if (!pb) {
    return (
      <>
        <PageHeader title="Campaigns" />
        <EmptyState
          title="Publish the playbook first"
          body="Every campaign is built on the published playbook: who to reach, what to offer, and what's true enough to say. Finish the orientation and publish it, then come back."
          actions={<ButtonLink href={`/w/${slug}/playbook`}>Go to the playbook</ButtonLink>}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Campaigns"
        note={<MarginNote>Each campaign is a plan. Change it and watch the map redraw.</MarginNote>}
        actions={newButton}
      />
      {campaigns.length === 0 ? (
        <EmptyState
          title="No campaigns yet"
          body={`Start one from playbook version ${pb.version}. It begins as an email sequence aimed at your ideal customers, and you shape it from there.`}
          actions={newButton}
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th scope="col" className="px-4 py-2.5 font-semibold">Campaign</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Channels</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Steps</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Playbook</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const st = STATUS_MARK[c.status];
                const channels = [c.plan.channels.email && "Email", c.plan.channels.phone && "Calls", c.plan.channels.linkedin && "LinkedIn"].filter(Boolean).join(" + ");
                return (
                  <tr key={c.id} className="border-b border-desk last:border-b-0">
                    <td className="px-4 py-3">
                      <Link href={`/w/${slug}/campaigns/${c.id}`} className="font-bold hover:underline">
                        {c.name}
                      </Link>
                      <span className="block text-xs text-muted">{c.plan.goal}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Mark color={st.color} tilt={0} className="text-[13px] font-bold">
                        {st.label}
                      </Mark>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{channels || "None"}</td>
                    <td className="px-4 py-3 tabular-nums">{c.plan.sequence.length}</td>
                    <td className="px-4 py-3 text-ink-soft">
                      Version {c.playbookVersion}
                      {c.playbookVersion < pb.version ? <span className="ml-1 text-[12px] font-semibold text-ballpoint">· v{pb.version} available</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
