import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { LeadForm } from "./lead-form";

export const metadata: Metadata = { title: "Add a lead" };
export const instant = false; // depends on the signed-in user

export default async function NewLeadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  if (!can(ctx.role, { lead: ["create"] })) notFound();

  return (
    <>
      <PageHeader title="Add a lead" />
      <Panel className="max-w-[720px] p-6">
        <LeadForm slug={slug} />
      </Panel>
    </>
  );
}
