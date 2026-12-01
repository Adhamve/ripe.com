import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { aiEnabled } from "@/lib/ai/client";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { getPlaybook } from "@/lib/playbook/data";
import { fieldsOf, isSectionKey, SECTIONS, sectionOf } from "@/lib/playbook/registry";
import { ActionForm } from "../action-form";
import { studyBestCustomers } from "../actions";
import { FieldBlock } from "../parts";

export const instant = false; // depends on the signed-in user

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: sectionOf(section)?.title ?? "Playbook" };
}

export default async function SectionPage({ params }: { params: Promise<{ slug: string; section: string }> }) {
  const { slug, section } = await params;
  if (!isSectionKey(section)) notFound();
  const ctx = await getWorkspaceContext(slug);
  const canEdit = can(ctx.role, { playbook: ["update"] });
  const { byField } = await getPlaybook(ctx.workspace.id);

  const index = SECTIONS.findIndex((s) => s.key === section);
  const def = SECTIONS[index];
  const prev = SECTIONS[index - 1];
  const next = SECTIONS[index + 1];
  const base = `/w/${slug}/playbook`;

  const bestWithSites = (byField.get("customers.best") ?? []).filter(
    (e) => typeof e.value === "object" && !Array.isArray(e.value) && (e.value as Record<string, string>).website,
  ).length;

  return (
    <>
      <PageHeader title={def.title} note={<MarginNote>{def.question}</MarginNote>} />
      <p className="-mt-3 max-w-[70ch] text-[15px] text-ink-soft">{def.summary}</p>

      {section === "customers" && canEdit ? (
        <Panel className="flex flex-col gap-2 px-5 py-4">
          <p className="font-semibold">Find what your best customers have in common</p>
          <p className="max-w-[72ch] text-sm text-ink-soft">
            We read your best customers&apos; websites and suggest the industries, regions and size that describe them. Suggestions
            show as &ldquo;From your best customers&rdquo; until you change them.
          </p>
          {aiEnabled() ? (
            <ActionForm
              action={studyBestCustomers}
              slug={slug}
              submitLabel={`Study ${bestWithSites || "my"} best customers`}
              pendingLabel="Reading their websites…"
              pendingNote="About a minute."
              variant="secondary"
              disabled={bestWithSites === 0}
            />
          ) : (
            <p className="text-sm text-muted">Needs AI. Set AI_PROVIDER=ollama or add ANTHROPIC_API_KEY in web/.env.local, then restart.</p>
          )}
          {bestWithSites === 0 ? <p className="text-[13px] text-muted">Add best customers with their websites below first.</p> : null}
        </Panel>
      ) : null}

      <Panel>
        {fieldsOf(section).map((f) => (
          <FieldBlock key={f.key} def={f} entries={byField.get(f.key) ?? []} slug={slug} canEdit={canEdit} />
        ))}
      </Panel>

      <nav aria-label="Sections" className="flex flex-wrap justify-between gap-3 text-[15px] font-semibold">
        {prev ? (
          <Link href={`${base}/${prev.key}`} className="text-ballpoint hover:underline">
            ← {prev.title}
          </Link>
        ) : (
          <Link href={`${base}/sources`} className="text-ballpoint hover:underline">
            ← Sources
          </Link>
        )}
        {next ? (
          <Link href={`${base}/${next.key}`} className="text-ballpoint hover:underline">
            {next.title} →
          </Link>
        ) : (
          <Link href={base} className="text-ballpoint hover:underline">
            Back to overview →
          </Link>
        )}
      </nav>
    </>
  );
}
