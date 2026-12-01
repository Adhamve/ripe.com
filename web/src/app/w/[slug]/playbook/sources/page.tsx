import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { listSources } from "@/lib/playbook/data";
import { ActionForm } from "../action-form";
import { addNote, addWebsite, deleteSource, draftFromSources, uploadFiles } from "../actions";

export const metadata: Metadata = { title: "Sources" };
export const instant = false; // depends on the signed-in user

const GROUPS = [
  { kind: "website", title: "Website pages" },
  { kind: "file", title: "Documents" },
  { kind: "note", title: "Notes" },
  { kind: "customer_site", title: "Your best customers' websites" },
] as const;

export default async function SourcesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canEdit = can(ctx.role, { playbook: ["update"] });
  const sources = await listSources(ctx.workspace.id);
  const companySources = sources.filter((s) => s.kind !== "customer_site");
  const ai = aiEnabled();

  return (
    <>
      <PageHeader
        title="Sources"
        note={<MarginNote>Give it everything you already have. The AI drafts from these, and every answer links back.</MarginNote>}
      />

      {canEdit ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel className="flex flex-col gap-3 p-5">
            <h2 className="font-display text-lg font-extrabold tracking-[-0.02em]">Your website</h2>
            <p className="text-sm text-ink-soft">We read the home page and up to 9 of the most useful pages: services, about, pricing, case studies.</p>
            <ActionForm action={addWebsite} slug={slug} submitLabel="Read website" pendingLabel="Reading pages…" pendingNote="Up to a minute.">
              <label htmlFor="url" className="sr-only">
                Website address
              </label>
              <Input id="url" name="url" placeholder="yourcompany.com" required autoComplete="url" />
            </ActionForm>
          </Panel>

          <Panel className="flex flex-col gap-3 p-5">
            <h2 className="font-display text-lg font-extrabold tracking-[-0.02em]">Documents</h2>
            <p className="text-sm text-ink-soft">Sales deck, case studies, pricing sheet, FAQ, winning emails. PDF, TXT, MD or CSV, up to 15 MB each.</p>
            <ActionForm action={uploadFiles} slug={slug} submitLabel="Upload" pendingLabel="Reading files…">
              <label htmlFor="files" className="sr-only">
                Files
              </label>
              <input
                id="files"
                name="files"
                type="file"
                multiple
                accept=".pdf,.txt,.md,.markdown,.csv,application/pdf,text/plain,text/markdown,text/csv"
                className="block w-full cursor-pointer rounded-[10px] border border-dashed border-line-strong bg-paper px-3 py-3 text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white"
              />
            </ActionForm>
          </Panel>

          <Panel className="flex flex-col gap-3 p-5">
            <h2 className="font-display text-lg font-extrabold tracking-[-0.02em]">A note</h2>
            <p className="text-sm text-ink-soft">Paste call notes, an email that worked, or anything your best rep would tell a new hire.</p>
            <ActionForm action={addNote} slug={slug} submitLabel="Add note" pendingLabel="Adding…">
              <label htmlFor="note-title" className="sr-only">
                Title
              </label>
              <Input id="note-title" name="title" placeholder="Title, e.g. Notes from our sales lead" />
              <label htmlFor="note-text" className="sr-only">
                Note
              </label>
              <Textarea id="note-text" name="text" rows={4} placeholder="What should a new caller know?" required />
            </ActionForm>
          </Panel>
        </div>
      ) : null}

      {GROUPS.map((g) => {
        const items = sources.filter((s) => s.kind === g.kind);
        if (!items.length) return null;
        return (
          <section key={g.kind} className="flex flex-col gap-2.5" aria-labelledby={`g-${g.kind}`}>
            <h2 id={`g-${g.kind}`} className="font-display text-xl font-extrabold tracking-[-0.02em]">
              {g.title} <span className="font-sans text-sm font-medium tracking-normal text-muted">({items.length})</span>
            </h2>
            <Panel>
              <ul>
                {items.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                    <span className="flex min-w-0 flex-1 flex-col">
                      {s.url ? (
                        <a href={s.url} target="_blank" rel="noreferrer" className="truncate font-semibold hover:underline">
                          {s.title}
                        </a>
                      ) : (
                        <span className="truncate font-semibold">{s.title}</span>
                      )}
                      <span className="text-[13px] text-muted">
                        {s.pageCount ? `${s.pageCount} pages · ` : ""}
                        {Math.round(s.charCount / 100) / 10}k characters
                        {s.truncated ? " · long, so only the first part is used" : ""}
                      </span>
                    </span>
                    {canEdit ? (
                      <form action={deleteSource}>
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="sourceId" value={s.id} />
                        <Button type="submit" size="sm" variant="ghost">
                          Remove
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          </section>
        );
      })}

      {sources.length === 0 ? (
        <Panel className="px-5 py-6 text-[15px] text-ink-soft">No sources yet. Start with your website: it takes a minute.</Panel>
      ) : null}

      {canEdit && companySources.length > 0 ? (
        <Panel className="flex flex-col gap-2 px-5 py-4">
          <p className="font-semibold">Done adding sources?</p>
          {ai ? (
            <ActionForm
              action={draftFromSources}
              slug={slug}
              submitLabel="Draft the playbook"
              pendingLabel="Reading your sources…"
              pendingNote="This usually takes one to three minutes."
            />
          ) : (
            <p className="text-sm text-ink-soft">
              AI drafting is off, so nothing is read automatically yet. Set <code className="rounded bg-desk px-1">AI_PROVIDER=ollama</code> (free) or
              add <code className="rounded bg-desk px-1">ANTHROPIC_API_KEY</code> in <code className="rounded bg-desk px-1">web/.env.local</code>, or
              answer the interview by hand.
            </p>
          )}
        </Panel>
      ) : null}
    </>
  );
}
