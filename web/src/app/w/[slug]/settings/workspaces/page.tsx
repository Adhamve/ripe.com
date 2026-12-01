import { count, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { person, workspace } from "@/db/schema";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { NewClientForm } from "./new-client-form";

export const metadata: Metadata = { title: "Clients" };
export const instant = false; // depends on the signed-in user

export default async function WorkspacesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const isTeam = ctx.org.plan === "team";

  const rows = await db
    .select({ id: workspace.id, name: workspace.name, slug: workspace.slug, industry: workspace.industry, leads: count(person.id) })
    .from(workspace)
    .leftJoin(person, eq(person.workspaceId, workspace.id))
    .where(eq(workspace.organizationId, ctx.org.id))
    .groupBy(workspace.id)
    .orderBy(workspace.createdAt);

  return (
    <>
      <PageHeader title={isTeam ? "Clients" : "Workspace"} />
      <p className="-mt-3 max-w-[64ch] text-[15px] text-ink-soft">
        {isTeam
          ? "Each client has its own workspace: its own leads, playbook, campaigns and reports. Your team works across all of them."
          : "The Individual plan has one workspace for your company. Switch to Team to run several clients."}
      </p>

      {isTeam && can(ctx.role, { workspace: ["create"] }) ? (
        <Panel className="flex flex-col gap-4 p-5">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Add a client</h2>
          <NewClientForm slug={slug} />
        </Panel>
      ) : null}

      <Panel>
        <ul>
          {rows.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3.5 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <Link href={`/w/${w.slug}/board`} className="truncate font-bold hover:underline">
                  {w.name}
                </Link>
                <span className="text-sm text-muted">{w.industry ?? "No industry set"}</span>
              </span>
              <span className="text-sm text-ink-soft tabular-nums">
                {w.leads} {w.leads === 1 ? "lead" : "leads"}
              </span>
              {w.slug === slug ? (
                <Mark tilt={0} className="text-[13px] font-bold">
                  You&apos;re here
                </Mark>
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
