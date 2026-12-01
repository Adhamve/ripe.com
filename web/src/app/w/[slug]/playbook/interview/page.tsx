import type { Metadata } from "next";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { getPlaybook } from "@/lib/playbook/data";
import { sectionOf } from "@/lib/playbook/registry";
import { hasContent, itemTitle, listToText } from "@/lib/playbook/state";
import { confirmEntry, saveField, saveItem } from "../actions";
import { ItemInputs, Quotes, SourceBadge } from "../parts";

export const metadata: Metadata = { title: "Interview" };
export const instant = false; // depends on the signed-in user

export default async function InterviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ skip?: string }>;
}) {
  const { slug } = await params;
  const { skip } = await searchParams;
  const ctx = await getWorkspaceContext(slug);
  const base = `/w/${slug}/playbook`;

  if (!can(ctx.role, { playbook: ["update"] })) {
    return (
      <>
        <PageHeader title="Interview" />
        <EmptyState title="Owners and managers answer the interview" body="You can read every section of the playbook from the overview." />
      </>
    );
  }

  const { byField, readiness } = await getPlaybook(ctx.workspace.id);
  const skipped = new Set((skip ?? "").split(",").filter(Boolean));
  const remaining = readiness.gaps.filter((g) => !skipped.has(g.def.key));
  const current = remaining[0];
  const progress = readiness.requiredTotal ? Math.round((100 * readiness.requiredDone) / readiness.requiredTotal) : 100;

  const header = (
    <>
      <PageHeader title="Interview" note={<MarginNote>One question at a time. Only what&apos;s missing or still a guess.</MarginNote>} />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span>
            <b>
              {readiness.requiredDone} of {readiness.requiredTotal}
            </b>{" "}
            required answers done
          </span>
          {skipped.size ? (
            <Link href={`${base}/interview`} className="font-semibold text-ballpoint hover:underline">
              Show the {skipped.size} skipped {skipped.size === 1 ? "question" : "questions"} again
            </Link>
          ) : null}
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-paper" aria-hidden="true">
          <div className="h-full rounded-full bg-hl-yellow" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </>
  );

  if (!current) {
    return (
      <>
        {header}
        <EmptyState
          title={readiness.ready ? "That's everything we need" : "You've seen every question"}
          body={
            readiness.ready
              ? "All required answers are in and confirmed. Publish the playbook from the overview, then keep improving any section whenever you like."
              : "Some required answers were skipped. Show them again when you're ready, or fill them in on the section pages."
          }
          actions={<ButtonLink href={base}>Go to the overview</ButtonLink>}
        />
      </>
    );
  }

  const { def, state } = current;
  const entries = byField.get(def.key) ?? [];
  const inferred = entries.filter((e) => e.status === "inferred" && hasContent(def, e.value));
  const trustedItems = entries.filter((e) => e.status !== "inferred").length;
  const skipHref = `${base}/interview?skip=${encodeURIComponent([...skipped, def.key].join(","))}`;
  const upNext = remaining.slice(1, 4);
  const fieldId = `answer-${def.key.replace(/\W/g, "-")}`;

  return (
    <>
      {header}
      <Panel className="flex flex-col gap-5 p-5 sm:p-7">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold tracking-[0.1em] text-muted uppercase">
            {sectionOf(def.section)?.title} · {def.required ? "Required" : "Optional"}
          </span>
          <h2 className="max-w-[30ch] font-display text-[30px] leading-tight font-extrabold tracking-[-0.03em]">{def.question}</h2>
          <MarginNote>{def.why}</MarginNote>
        </div>

        {inferred.length > 0 ? (
          <div className="flex flex-col gap-3 rounded-xl bg-hl-yellow-soft p-4">
            <p className="text-sm font-semibold">
              {state === "confirm" ? "Here's what we think. Is it right?" : "Suggestions from your sources"}
            </p>
            <ul className="flex flex-col gap-3">
              {inferred.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 rounded-lg bg-paper px-3.5 py-3">
                  <p className="text-[15px] whitespace-pre-line">
                    {def.type === "items" ? itemTitle(def, e.value) : listToText(e.value)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <SourceBadge entry={e} />
                    <form action={confirmEntry}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="entryId" value={e.id} />
                      <Button type="submit" size="sm">
                        Yes, that&apos;s right
                      </Button>
                    </form>
                  </div>
                  <Quotes citations={e.citations} />
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-muted">Or write your own answer below.</p>
          </div>
        ) : null}

        {def.type === "items" ? (
          <form action={saveItem} className="flex flex-col gap-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="fieldKey" value={def.key} />
            {def.minItems && def.minItems > 1 ? (
              <p className="text-sm">
                <Mark tilt={0} className="font-bold">
                  {trustedItems} of {def.minItems}
                </Mark>{" "}
                added. Add them one at a time.
              </p>
            ) : null}
            <ItemInputs def={def} prefix={fieldId} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit">Add {def.itemNoun ?? "item"}</Button>
              <Link href={skipHref} className="text-sm font-semibold text-muted hover:text-ink">
                Skip for now
              </Link>
            </div>
          </form>
        ) : (
          <form action={saveField} className="flex flex-col gap-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="fieldKey" value={def.key} />
            <label htmlFor={fieldId} className="sr-only">
              {def.label}
            </label>
            {def.type === "text" ? (
              <Input id={fieldId} name="value" placeholder={def.placeholder} required />
            ) : (
              <Textarea
                id={fieldId}
                name="value"
                rows={def.type === "list" ? 4 : 3}
                placeholder={def.placeholder ?? (def.type === "list" ? "One per line" : undefined)}
                required
              />
            )}
            {def.hint ? <p className="-mt-2 text-[13px] text-muted">{def.hint}</p> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit">Save and continue</Button>
              <Link href={skipHref} className="text-sm font-semibold text-muted hover:text-ink">
                Skip for now
              </Link>
            </div>
          </form>
        )}
      </Panel>

      {upNext.length ? (
        <section className="flex flex-col gap-2" aria-labelledby="next-h">
          <h2 id="next-h" className="text-xs font-bold tracking-[0.1em] text-muted uppercase">
            Up next
          </h2>
          <ul className="flex flex-col gap-1 text-[15px] text-ink-soft">
            {upNext.map((g) => (
              <li key={g.def.key}>
                {g.def.question} {g.def.required ? null : <span className="text-[13px] text-muted">(optional)</span>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
