import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Button } from "@/components/ui/button";
import { Mark, MarginNote } from "@/components/ui/mark";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { company, person, user } from "@/db/schema";
import { getWorkspaceContext } from "@/lib/dal";
import { BOARD_GROUPS, STATUS_INFO } from "@/lib/lead-status";
import { can } from "@/lib/permissions";
import { addSampleLeads } from "../actions";
import { StatusSelect } from "./status-select";

export const metadata: Metadata = { title: "Call board" };
export const instant = false; // depends on the signed-in user

const COLS = "grid grid-cols-[minmax(170px,1.3fr)_minmax(200px,1.6fr)_56px_150px_minmax(140px,1fr)_96px] gap-3";
const TILTS = [-1, 1, -0.5, 0.75, -1.25];

export default async function BoardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canEdit = can(ctx.role, { lead: ["update"] });
  const canCreate = can(ctx.role, { lead: ["create"] });

  const leads = await db
    .select({
      id: person.id,
      kind: person.kind,
      firstName: person.firstName,
      lastName: person.lastName,
      title: person.title,
      street: person.street,
      city: person.city,
      companyName: company.name,
      whyNow: person.whyNow,
      status: person.status,
      fitScore: person.fitScore,
      nextStep: person.nextStep,
      source: person.source,
      ownerName: user.name,
    })
    .from(person)
    .leftJoin(user, eq(person.ownerId, user.id))
    .leftJoin(company, eq(person.companyId, company.id))
    .where(eq(person.workspaceId, ctx.workspace.id))
    .orderBy(desc(person.fitScore), desc(person.createdAt));

  if (leads.length === 0) {
    return (
      <>
        <PageHeader title="Call board" note={<MarginNote>Nothing to call yet. Add leads, or try it with sample data.</MarginNote>} />
        <EmptyState
          title="Your call board is empty"
          body={
            <>
              Leads you add or import land here, grouped by what to do next: <Mark>Call now</Mark>,{" "}
              <Mark color="orange" tilt={1}>Waiting</Mark> and <Mark color="green">Done</Mark>. Research and imports
              arrive in later phases. For now, add a lead by hand or load 7 sample homeowners to see how it works.
            </>
          }
          actions={
            canCreate ? (
              <>
                <form action={addSampleLeads}>
                  <input type="hidden" name="slug" value={slug} />
                  <Button type="submit">Add sample leads</Button>
                </form>
                <ButtonLink href={`/w/${slug}/people/new`} variant="secondary">
                  Add a lead
                </ButtonLink>
              </>
            ) : null
          }
        />
      </>
    );
  }

  const groups = BOARD_GROUPS.map((g) => ({ ...g, rows: leads.filter((l) => g.statuses.includes(l.status)) }));
  const toCall = groups[0].rows.length;
  const booked = leads.filter((l) => l.status === "booked").length;
  const hasSamples = leads.some((l) => l.source === "sample");

  return (
    <>
      <PageHeader
        title="Call board"
        note={
          <MarginNote>
            {toCall === 0
              ? "Nobody left to call right now."
              : `${toCall} ${toCall === 1 ? "lead is" : "leads are"} ready to call, highest fit first.`}
          </MarginNote>
        }
        actions={
          canCreate ? (
            <ButtonLink href={`/w/${slug}/people/new`} variant="secondary">
              Add a lead
            </ButtonLink>
          ) : null
        }
      />

      <Panel className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 text-[15px]">
        <span className="font-bold">Today</span>
        {groups.map((g) => (
          <span key={g.key}>
            <b className="tabular-nums">{g.rows.length}</b> {g.summary}
          </span>
        ))}
        <span>
          <b className="tabular-nums">{booked}</b> booked
        </span>
        {hasSamples ? <span className="ml-auto text-sm text-muted">Includes sample leads</span> : null}
      </Panel>

      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2.5" aria-labelledby={`group-${g.key}`}>
          <h2 id={`group-${g.key}`} className="flex items-baseline gap-2.5 font-display text-xl font-extrabold tracking-[-0.02em]">
            <Mark color={g.color}>{g.label}</Mark>
            <span className="font-sans text-[13px] font-medium tracking-normal text-muted">
              {g.rows.length} {g.rows.length === 1 ? "lead" : "leads"}
            </span>
          </h2>
          <Panel className="overflow-x-auto">
            <div className="min-w-[860px]" role="table" aria-labelledby={`group-${g.key}`}>
              <div role="row" className={`${COLS} border-b border-line px-4 py-2.5 text-xs font-semibold text-muted`}>
                <span role="columnheader">Lead</span>
                <span role="columnheader">Why now</span>
                <span role="columnheader">Caller</span>
                <span role="columnheader">Status</span>
                <span role="columnheader">Next step</span>
                <span role="columnheader">Fit</span>
              </div>
              {g.rows.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted">Nothing here right now.</p>
              ) : (
                g.rows.map((l, i) => {
                  const name = [l.firstName, l.lastName].filter(Boolean).join(" ");
                  const sub =
                    l.kind === "homeowner"
                      ? [l.street, l.city].filter(Boolean).join(", ")
                      : [l.title, l.companyName].filter(Boolean).join(" · ");
                  return (
                    <div key={l.id} role="row" className={`${COLS} items-center border-b border-desk px-4 py-2.5 last:border-b-0`}>
                      <div role="cell" className="flex min-w-0 flex-col">
                        <span className="truncate font-bold">
                          <Link href={`/w/${slug}/people/${l.id}`} className="hover:underline">
                            {name}
                          </Link>
                          {l.source === "sample" ? (
                            <span className="ml-2 rounded border border-line px-1.5 py-px text-[10px] font-semibold tracking-wide text-muted uppercase">
                              Sample
                            </span>
                          ) : null}
                        </span>
                        <span className="truncate text-xs text-muted">{sub || "—"}</span>
                      </div>
                      <span role="cell" className="font-note text-[17px] leading-snug text-ballpoint italic">
                        {l.whyNow ?? <span className="font-sans text-sm text-muted not-italic">No reason found yet</span>}
                      </span>
                      <span role="cell">
                        <Avatar name={l.ownerName} />
                      </span>
                      <span role="cell">
                        <StatusSelect
                          slug={slug}
                          personId={l.id}
                          status={l.status}
                          name={name}
                          disabled={!canEdit}
                          tilt={TILTS[i % TILTS.length]}
                        />
                      </span>
                      <span role="cell" className="text-sm text-ink-soft">
                        {l.nextStep ?? STATUS_INFO[l.status].label}
                      </span>
                      <span role="cell" className="flex items-center gap-2">
                        {l.fitScore != null ? (
                          <>
                            <span className="block h-1.5 w-12 overflow-hidden rounded bg-desk">
                              <span className="block h-full bg-ink" style={{ width: `${l.fitScore}%` }} />
                            </span>
                            <b className="tabular-nums">{l.fitScore}</b>
                          </>
                        ) : (
                          <span className="text-sm text-muted">—</span>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </Panel>
        </section>
      ))}
    </>
  );
}
