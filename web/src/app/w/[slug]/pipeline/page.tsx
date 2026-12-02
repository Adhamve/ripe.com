import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Mark, MarginNote, type MarkColor } from "@/components/ui/mark";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { company, deal, person, pipelineStage } from "@/db/schema";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { moveDeal } from "../people/actions";

export const metadata: Metadata = { title: "Pipeline" };
export const instant = false; // depends on the signed-in user

const COLORS = new Set(["yellow", "orange", "blue", "green", "pink", "gray"]);

export default async function PipelinePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canUpdate = can(ctx.role, { lead: ["update"] });
  const [stages, deals] = await Promise.all([
    db.select().from(pipelineStage).where(eq(pipelineStage.workspaceId, ctx.workspace.id)).orderBy(asc(pipelineStage.position)),
    db
      .select({ id: deal.id, title: deal.title, stageKey: deal.stageKey, personId: deal.personId, companyName: company.name, whyNow: person.whyNow, fitScore: person.fitScore })
      .from(deal)
      .leftJoin(person, eq(deal.personId, person.id))
      .leftJoin(company, eq(deal.companyId, company.id))
      .where(eq(deal.workspaceId, ctx.workspace.id))
      .orderBy(asc(deal.createdAt)),
  ]);

  return (
    <>
      <PageHeader title="Pipeline" note={<MarginNote>Deals move as calls and replies happen. Move them by hand any time.</MarginNote>} />
      {deals.length === 0 ? (
        <EmptyState
          title="No deals yet"
          body="Open a lead and choose Add to pipeline. Booked meetings will land here automatically once sending arrives."
          actions={<ButtonLink href={`/w/${slug}/people`}>Go to people</ButtonLink>}
        />
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[1000px] gap-3" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
            {stages.map((s) => {
              const items = deals.filter((d) => d.stageKey === s.key);
              const color = (COLORS.has(s.color) ? s.color : "gray") as MarkColor;
              return (
                <section key={s.id} className="flex min-w-0 flex-col gap-2 rounded-xl bg-paper/60 p-2" aria-label={s.label}>
                  <h2 className="flex items-center justify-between gap-2 px-1 pt-1">
                    <Mark color={color} tilt={0} className="font-display text-[15px] font-extrabold">
                      {s.label}
                    </Mark>
                    <span className="text-xs text-muted tabular-nums">{items.length}</span>
                  </h2>
                  {items.map((d) => (
                    <article key={d.id} className="flex flex-col gap-1.5 rounded-lg border border-line bg-paper p-3">
                      <Link href={`/w/${slug}/people/${d.personId}`} className="font-semibold hover:underline">
                        {d.title}
                      </Link>
                      {d.companyName ? <span className="text-xs text-muted">{d.companyName}</span> : null}
                      {d.whyNow ? <span className="font-note text-[14px] leading-snug text-ballpoint italic">{d.whyNow}</span> : null}
                      {canUpdate ? (
                        <form action={moveDeal} className="mt-1 flex items-center gap-1.5">
                          <input type="hidden" name="slug" value={slug} />
                          <input type="hidden" name="dealId" value={d.id} />
                          <label className="sr-only" htmlFor={`st-${d.id}`}>
                            Stage for {d.title}
                          </label>
                          <select id={`st-${d.id}`} name="stageKey" defaultValue={d.stageKey} className="min-h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-1.5 text-[12.5px]">
                            {stages.map((x) => (
                              <option key={x.key} value={x.key}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="min-h-8 cursor-pointer rounded-md border border-line-strong px-2 text-[12.5px] font-semibold hover:bg-desk">
                            Move
                          </button>
                        </form>
                      ) : null}
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
