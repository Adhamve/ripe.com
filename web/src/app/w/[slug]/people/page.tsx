import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Mark } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { company, person } from "@/db/schema";
import { getWorkspaceContext } from "@/lib/dal";
import { STATUS_INFO } from "@/lib/lead-status";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "People" };
export const instant = false; // depends on the signed-in user

export default async function PeoplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canCreate = can(ctx.role, { lead: ["create"] });

  const people = await db
    .select({
      id: person.id,
      kind: person.kind,
      firstName: person.firstName,
      lastName: person.lastName,
      title: person.title,
      email: person.email,
      phone: person.phone,
      city: person.city,
      status: person.status,
      companyName: company.name,
    })
    .from(person)
    .leftJoin(company, eq(person.companyId, company.id))
    .where(eq(person.workspaceId, ctx.workspace.id))
    .orderBy(desc(person.createdAt));

  const add = canCreate ? <ButtonLink href={`/w/${slug}/people/new`}>Add a lead</ButtonLink> : null;

  return (
    <>
      <PageHeader title="People" actions={add} />
      {people.length === 0 ? (
        <EmptyState title="No people yet" body="Everyone you call or email in this workspace shows up here, with their full history." actions={add} />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-semibold text-muted">
                <th scope="col" className="px-4 py-2.5 font-semibold">Name</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Type</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Phone</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Email</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="border-b border-desk last:border-b-0">
                  <td className="px-4 py-3">
                    <span className="block font-bold">{[p.firstName, p.lastName].filter(Boolean).join(" ")}</span>
                    <span className="text-xs text-muted">
                      {p.kind === "homeowner" ? p.city : [p.title, p.companyName].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">{p.kind === "homeowner" ? "Homeowner" : "Business contact"}</td>
                  <td className="px-4 py-3 tabular-nums">{p.phone ?? "—"}</td>
                  <td className="px-4 py-3">{p.email ?? "—"}</td>
                  <td className="px-4 py-3">
                    <Mark color={STATUS_INFO[p.status].color} tilt={0} className="text-[13px] font-bold">
                      {STATUS_INFO[p.status].label}
                    </Mark>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
