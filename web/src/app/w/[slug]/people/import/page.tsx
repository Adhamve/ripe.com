import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Label, Textarea } from "@/components/ui/field";
import { MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { getWorkspaceContext } from "@/lib/dal";
import { FIELD_LABEL, IMPORT_FIELDS } from "@/lib/leads/csv";
import { can } from "@/lib/permissions";
import { ActionForm } from "../../playbook/action-form";
import { importLeads } from "../actions";

export const metadata: Metadata = { title: "Import leads" };
export const instant = false; // depends on the signed-in user

export default async function ImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  if (!can(ctx.role, { lead: ["create"] })) notFound();

  return (
    <>
      <PageHeader title="Import leads" note={<MarginNote>From a CRM export, a spreadsheet, or a list you bought.</MarginNote>} />
      <Panel className="flex max-w-[760px] flex-col gap-4 p-6">
        <ActionForm action={importLeads} slug={slug} submitLabel="Import" pendingLabel="Importing and checking emails…">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm font-semibold">Who are these leads?</legend>
            {(
              [
                ["business_contact", "People at companies"],
                ["homeowner", "Homeowners"],
              ] as const
            ).map(([v, label], i) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-line-strong px-3.5 text-[15px] has-[:checked]:border-ink has-[:checked]:bg-hl-yellow-soft">
                <input type="radio" name="kind" value={v} defaultChecked={i === 0} className="size-4 accent-ballpoint" />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="file">CSV file</Label>
            <input
              id="file"
              name="file"
              type="file"
              accept=".csv,text/csv,text/plain"
              className="block w-full cursor-pointer rounded-[10px] border border-dashed border-line-strong bg-paper px-3 py-3 text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="text">Or paste the rows</Label>
            <Textarea id="text" name="text" rows={5} placeholder={"First name,Last name,Email,Company,Website\nMaria,Lopez,maria@acme.com,Acme Logistics,acme.com"} />
          </div>
        </ActionForm>
        <div className="flex flex-col gap-2 border-t border-line pt-4 text-sm text-ink-soft">
          <p>
            <b>Columns we recognize:</b> {IMPORT_FIELDS.map((f) => FIELD_LABEL[f]).join(", ")}. Common spellings like &ldquo;E-mail&rdquo; or &ldquo;Organization&rdquo; work too.
          </p>
          <p>
            Leads with an email already in this workspace are skipped, and so are companies on your playbook&apos;s do-not-contact list. Each email gets a free check: valid format and a domain that receives mail.
          </p>
        </div>
      </Panel>
    </>
  );
}
