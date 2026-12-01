import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import type { Citation } from "@/db/schema";
import type { FieldDef } from "@/lib/playbook/registry";
import { fieldState, itemTitle, listToText, type EntryRow } from "@/lib/playbook/state";
import { confirmEntry, deleteEntry, saveField, saveItem } from "./actions";

const pill = "inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold";

/** Where a value came from. The core promise of the orientation: nothing without a source. */
export function SourceBadge({ entry }: { entry: Pick<EntryRow, "status" | "citations"> }) {
  const first = entry.citations[0];
  const more = entry.citations.length > 1 ? ` +${entry.citations.length - 1}` : "";
  switch (entry.status) {
    case "confirmed":
      return (
        <span className={`${pill} bg-desk text-ink-soft`}>
          {first ? `Confirmed · ${first.label}${more}` : "You said"}
        </span>
      );
    case "sourced":
      return <span className={`${pill} truncate bg-ballpoint-soft text-ballpoint`}>{`From ${first?.label ?? "a source"}${more}`}</span>;
    case "derived":
      return <span className={`${pill} bg-hl-green/45 text-ink`}>From your best customers</span>;
    default:
      return <span className={`${pill} bg-hl-orange/60 text-ink`}>Inferred · confirm to use</span>;
  }
}

export function Quotes({ citations }: { citations: Citation[] }) {
  const withQuotes = citations.filter((c) => c.quote);
  if (!withQuotes.length) return null;
  return (
    <details className="text-[13px]">
      <summary className="cursor-pointer font-medium text-ballpoint hover:underline">Show the source</summary>
      <ul className="mt-2 flex flex-col gap-2">
        {withQuotes.map((c, i) => (
          <li key={`${c.sourceId}-${i}`} className="rounded-lg bg-desk px-3 py-2">
            <span className="font-note text-[15px] italic">“{c.quote}”</span>
            <span className="mt-1 block text-muted">
              {c.url ? (
                <a href={c.url} target="_blank" rel="noreferrer" className="hover:underline">
                  {c.label}
                </a>
              ) : (
                c.label
              )}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ConfirmButton({ slug, entryId }: { slug: string; entryId: string }) {
  return (
    <form action={confirmEntry}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="entryId" value={entryId} />
      <Button type="submit" size="sm" variant="secondary">
        Confirm
      </Button>
    </form>
  );
}

function StateMark({ def, entries }: { def: FieldDef; entries: EntryRow[] }) {
  const state = fieldState(def, entries);
  if (state === "done") return <span className="text-[12px] font-semibold text-muted">Done</span>;
  if (def.required) {
    return <span className="rounded-mark bg-hl-yellow px-2 text-[12px] font-bold">{state === "confirm" ? "Confirm to count" : "Required"}</span>;
  }
  return <span className="text-[12px] text-muted">Optional</span>;
}

function FieldHeader({ def, entries }: { def: FieldDef; entries: EntryRow[] }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-display text-lg font-extrabold tracking-[-0.02em]">{def.label}</h3>
      <StateMark def={def} entries={entries} />
    </div>
  );
}

/** Editor for a text, long-text or list field. */
export function ValueField({ def, entries, slug, canEdit }: { def: FieldDef; entries: EntryRow[]; slug: string; canEdit: boolean }) {
  const entry = entries[0];
  const current = def.type === "list" ? listToText(entry?.value) : typeof entry?.value === "string" ? entry.value : "";
  const id = `f-${def.key.replace(/\W/g, "-")}`;

  return (
    <div className="flex flex-col gap-2.5 border-b border-desk px-5 py-5 last:border-b-0">
      <FieldHeader def={def} entries={entries} />
      {def.hint ? <p className="text-[13px] text-muted">{def.hint}</p> : null}
      {entry ? (
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge entry={entry} />
          {canEdit && entry.status === "inferred" ? <ConfirmButton slug={slug} entryId={entry.id} /> : null}
        </div>
      ) : null}
      {canEdit ? (
        <form action={saveField} className="flex flex-col gap-2" key={entry ? `${entry.id}-${entry.updatedAt.getTime()}` : "new"}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="fieldKey" value={def.key} />
          <label htmlFor={id} className="sr-only">
            {def.label}
          </label>
          {def.type === "text" ? (
            <Input id={id} name="value" defaultValue={current} placeholder={def.placeholder} />
          ) : (
            <Textarea
              id={id}
              name="value"
              defaultValue={current}
              placeholder={def.placeholder ?? (def.type === "list" ? "One per line" : undefined)}
              rows={def.type === "list" ? Math.max(3, current.split("\n").length + 1) : 3}
            />
          )}
          <div>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-[15px] whitespace-pre-line text-ink-soft">{current || "Not answered yet."}</p>
      )}
      {entry ? <Quotes citations={entry.citations} /> : null}
    </div>
  );
}

export function ItemInputs({ def, value, prefix }: { def: FieldDef; value?: Record<string, string>; prefix: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(def.itemFields ?? []).map((f) => {
        const id = `${prefix}-${f.key}`;
        const v = value?.[f.key] ?? "";
        return (
          <div key={f.key} className={`flex flex-col gap-1.5 ${f.kind === "longtext" ? "sm:col-span-2" : ""}`}>
            <label htmlFor={id} className="text-[13px] font-semibold">
              {f.label}
            </label>
            {f.kind === "select" ? (
              <Select id={id} name={`item.${f.key}`} defaultValue={v}>
                <option value="">Choose…</option>
                {f.options?.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                {v && !f.options?.includes(v) ? <option value={v}>{v}</option> : null}
              </Select>
            ) : f.kind === "longtext" ? (
              <Textarea id={id} name={`item.${f.key}`} defaultValue={v} rows={2} placeholder={f.placeholder} />
            ) : (
              <Input id={id} name={`item.${f.key}`} defaultValue={v} placeholder={f.placeholder} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Editor for a collection field: customers, offerings, proof points and so on. */
export function ItemsField({ def, entries, slug, canEdit }: { def: FieldDef; entries: EntryRow[]; slug: string; canEdit: boolean }) {
  const noun = def.itemNoun ?? "item";
  return (
    <div className="flex flex-col gap-3 border-b border-desk px-5 py-5 last:border-b-0">
      <FieldHeader def={def} entries={entries} />
      {def.hint ? <p className="text-[13px] text-muted">{def.hint}</p> : null}
      {def.minItems && def.minItems > 1 ? (
        <p className="text-[13px] text-muted">
          Needs at least {def.minItems} confirmed. {entries.filter((e) => e.status !== "inferred").length} so far.
        </p>
      ) : null}

      {entries.length === 0 ? <p className="text-[15px] text-ink-soft">None yet.</p> : null}

      <ul className="flex flex-col gap-2">
        {entries.map((e, i) => {
          const value = (typeof e.value === "object" && !Array.isArray(e.value) ? e.value : {}) as Record<string, string>;
          const title = itemTitle(def, value) || `${noun} ${i + 1}`;
          return (
            <li key={`${e.id}-${e.updatedAt.getTime()}`} className="rounded-xl border border-line">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
                  <SourceBadge entry={e} />
                  <span className="text-[13px] font-medium text-ballpoint">{canEdit ? "Edit" : "Details"}</span>
                </summary>
                <div className="flex flex-col gap-3 border-t border-line px-4 py-4">
                  {canEdit ? (
                    <form action={saveItem} className="flex flex-col gap-3">
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="fieldKey" value={def.key} />
                      <input type="hidden" name="entryId" value={e.id} />
                      <ItemInputs def={def} value={value} prefix={`i-${e.id}`} />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" size="sm">
                          {e.status === "confirmed" ? "Save" : "Save and confirm"}
                        </Button>
                        <Button type="submit" size="sm" variant="danger" formAction={deleteEntry}>
                          Remove
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <dl className="grid gap-2 text-sm">
                      {(def.itemFields ?? []).map((f) =>
                        value[f.key] ? (
                          <div key={f.key}>
                            <dt className="font-semibold">{f.label}</dt>
                            <dd className="whitespace-pre-line text-ink-soft">{value[f.key]}</dd>
                          </div>
                        ) : null,
                      )}
                    </dl>
                  )}
                  <Quotes citations={e.citations} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      {canEdit ? (
        <details className="rounded-xl border border-dashed border-line-strong">
          <summary className="cursor-pointer list-none px-4 py-3 text-[15px] font-semibold text-ballpoint [&::-webkit-details-marker]:hidden">
            + Add a {noun}
          </summary>
          <form action={saveItem} className="flex flex-col gap-3 border-t border-line px-4 py-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="fieldKey" value={def.key} />
            <ItemInputs def={def} prefix={`new-${def.key.replace(/\W/g, "-")}`} />
            <div>
              <Button type="submit" size="sm">
                Add {noun}
              </Button>
            </div>
          </form>
        </details>
      ) : null}
    </div>
  );
}

export function FieldBlock(props: { def: FieldDef; entries: EntryRow[]; slug: string; canEdit: boolean }) {
  return props.def.type === "items" ? <ItemsField {...props} /> : <ValueField {...props} />;
}
