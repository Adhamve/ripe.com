import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { Mark } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { company, person } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext } from "@/lib/dal";
import { STATUS_INFO } from "@/lib/lead-status";
import { can } from "@/lib/permissions";
import { checkEmails, researchLeads } from "./actions";
import { AutoRefresh } from "./auto-refresh";

export const metadata: Metadata = { title: "People" };
export const instant = false; // depends on the signed-in user

const EMAIL_STATE: Record<string, { label: string; tone: string }> = {
  valid: { label: "Deliverable", tone: "text-[#1b7a4a]" },
  no_mx: { label: "Domain takes no mail", tone: "text-danger" },
  invalid: { label: "Bad format", tone: "text-danger" },
  unchecked: { label: "Not checked", tone: "text-muted" },
};

const RESEARCH_STATE: Record<string, string> = {
  idle: "Not researched",
  queued: "Waiting",
  running: "Researching…",
  done: "Researched",
  failed: "Couldn't research",
};

export default async function PeoplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canCreate = can(ctx.role, { lead: ["create"] });
  const canUpdate = can(ctx.role, { lead: ["update"] });

  const people = await db
    .select({
      id: person.id,
      kind: person.kind,
      firstName: person.firstName,
      lastName: person.lastName,
      title: person.title,
      email: person.email,
      emailStatus: person.emailStatus,
      phone: person.phone,
      city: person.city,
      status: person.status,
      fitScore: person.fitScore,
      researchStatus: person.researchStatus,
      researchError: person.researchError,
      companyName: company.name,
    })
    .from(person)
    .leftJoin(company, eq(person.companyId, company.id))
    .where(eq(person.workspaceId, ctx.workspace.id))
    .orderBy(desc(person.createdAt));

  const busy = people.filter((p) => p.researchStatus === "queued" || p.researchStatus === "running").length;
  const toResearch = people.filter((p) => p.kind === "business_contact" && (p.researchStatus === "idle" || p.researchStatus === "failed")).length;
  const actions = (
    <>
      {canCreate ? (
        <>
          <ButtonLink href={`/w/${slug}/people/import`} variant="secondary">
            Import CSV
          </ButtonLink>
          <ButtonLink href={`/w/${slug}/people/new`} variant="secondary">
            Add a lead
          </ButtonLink>
        </>
      ) : null}
      {canUpdate && aiEnabled() && toResearch > 0 ? (
        <form action={researchLeads}>
          <input type="hidden" name="slug" value={slug} />
          <Button type="submit">Research {toResearch} {toResearch === 1 ? "lead" : "leads"}</Button>
        </form>
      ) : null}
    </>
  );

  return (
    <>
      <PageHeader title="People" actions={actions} />
      {busy ? (
        <Panel className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span>
            <b>{busy}</b> {busy === 1 ? "lead is" : "leads are"} being researched in the background. Each takes a minute or two on the local model.
          </span>
          <AutoRefresh seconds={8} />
        </Panel>
      ) : null}
      {people.length === 0 ? (
        <EmptyState
          title="No people yet"
          body="Import a CSV, add leads by hand, or load sample leads on the board. Everyone you reach in this workspace shows up here, with their history."
          actions={actions}
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th scope="col" className="px-4 py-2.5 font-semibold">Name</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Email</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Phone</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Research</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Fit</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const email = EMAIL_STATE[p.emailStatus] ?? EMAIL_STATE.unchecked;
                return (
                  <tr key={p.id} className="border-b border-desk last:border-b-0">
                    <td className="px-4 py-3">
                      <Link href={`/w/${slug}/people/${p.id}`} className="block font-bold hover:underline">
                        {[p.firstName, p.lastName].filter(Boolean).join(" ")}
                      </Link>
                      <span className="text-xs text-muted">
                        {p.kind === "homeowner" ? p.city : [p.title, p.companyName].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {p.email ? (
                        <>
                          <span className="block">{p.email}</span>
                          <span className={`text-xs ${email.tone}`}>{email.label}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{p.phone ?? "—"}</td>
                    <td className="px-4 py-3 text-[13px]" title={p.researchError ?? undefined}>
                      <span className={p.researchStatus === "failed" ? "text-danger" : p.researchStatus === "done" ? "" : "text-muted"}>
                        {RESEARCH_STATE[p.researchStatus] ?? p.researchStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{p.fitScore ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Mark color={STATUS_INFO[p.status].color} tilt={0} className="text-[13px] font-bold">
                        {STATUS_INFO[p.status].label}
                      </Mark>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
      {canUpdate && people.some((p) => p.email) ? (
        <form action={checkEmails} className="text-sm">
          <input type="hidden" name="slug" value={slug} />
          <button type="submit" className="cursor-pointer font-semibold text-ballpoint hover:underline">
            Check all emails again
          </button>{" "}
          <span className="text-muted">(free check: valid format and a domain that receives mail)</span>
        </form>
      ) : null}
    </>
  );
}
