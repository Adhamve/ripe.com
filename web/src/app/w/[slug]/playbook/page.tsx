import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { aiEnabled } from "@/lib/ai/client";
import { listCampaigns } from "@/lib/campaigns/service";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { getPlaybook, lastRun, listSources, listVersions } from "@/lib/playbook/data";
import { SECTIONS } from "@/lib/playbook/registry";
import { ActionForm } from "./action-form";
import { draftFromSources, publishVersion } from "./actions";

export const metadata: Metadata = { title: "Playbook" };
export const instant = false; // depends on the signed-in user

const SECTION_STATE = {
  done: { label: "Done", color: "bg-hl-green" },
  confirm: { label: "Needs confirming", color: "bg-hl-orange" },
  partial: { label: "In progress", color: "bg-hl-yellow" },
  empty: { label: "Not started", color: "bg-hl-gray" },
} as const;

function formatDate(d: Date) {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default async function PlaybookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const canEdit = can(ctx.role, { playbook: ["update"] });
  const ai = aiEnabled();
  const [{ readiness }, sources, versions, run, campaigns] = await Promise.all([
    getPlaybook(ctx.workspace.id),
    listSources(ctx.workspace.id),
    listVersions(ctx.workspace.id),
    lastRun(ctx.workspace.id, "draft"),
    listCampaigns(ctx.workspace.id),
  ]);
  const outdated = versions[0] ? campaigns.filter((c) => c.playbookVersion < versions[0].version) : [];
  const companySources = sources.filter((s) => s.kind !== "customer_site");
  const base = `/w/${slug}/playbook`;
  const nextVersion = (versions[0]?.version ?? 0) + 1;
  const requiredLeft = readiness.requiredTotal - readiness.requiredDone;

  const steps = [
    {
      n: 1,
      title: "Feed it your material",
      status: companySources.length ? `${companySources.length} ${companySources.length === 1 ? "source" : "sources"}` : "Nothing yet",
      done: companySources.length > 0,
      href: `${base}/sources`,
    },
    {
      n: 2,
      title: "AI drafts the playbook",
      status: !ai ? "AI is off" : run?.status === "done" ? `Drafted ${formatDate(run.finishedAt ?? run.startedAt)}` : run?.status === "failed" ? "Last draft failed" : "Not drafted yet",
      done: run?.status === "done",
      href: `${base}/sources`,
    },
    {
      n: 3,
      title: "Interview fills the gaps",
      status: requiredLeft ? `${requiredLeft} required ${requiredLeft === 1 ? "answer" : "answers"} left` : "All required answers in",
      done: requiredLeft === 0,
      href: `${base}/interview`,
    },
    {
      n: 4,
      title: "You confirm",
      status: readiness.inferredCount ? `${readiness.inferredCount} inferred to check` : "Nothing waiting",
      done: readiness.inferredCount === 0 && readiness.requiredDone > 0,
      href: `${base}/interview`,
    },
    {
      n: 5,
      title: "Publish",
      status: versions[0] ? `Version ${versions[0].version} is live` : "Not published yet",
      done: versions.length > 0,
      href: base,
    },
  ];

  return (
    <>
      <PageHeader
        title="Playbook"
        note={<MarginNote>Teach it {ctx.workspace.name} once. Every answer keeps its source.</MarginNote>}
      />

      <Panel className="flex flex-wrap items-center gap-x-8 gap-y-5 p-5 sm:p-6">
        <div className="flex min-w-[220px] flex-1 flex-col gap-2.5">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[44px] leading-none font-extrabold tracking-[-0.04em] tabular-nums">
              {readiness.percent}%
            </span>
            <span className="text-[15px] text-ink-soft">ready</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-desk" aria-hidden="true">
            <div className="h-full rounded-full bg-hl-yellow" style={{ width: `${readiness.percent}%` }} />
          </div>
          <p className="text-[15px] text-ink-soft">
            <b className="text-ink">
              {readiness.requiredDone} of {readiness.requiredTotal}
            </b>{" "}
            required answers done.{" "}
            {readiness.ready ? "Campaigns can use it once you publish." : "Campaigns unlock when all of them are done."}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {!canEdit ? (
            <p className="max-w-[36ch] text-sm text-muted">Owners and managers edit the playbook. You can read every section.</p>
          ) : readiness.ready ? (
            <ActionForm action={publishVersion} slug={slug} submitLabel={`Publish version ${nextVersion}`} pendingLabel="Publishing…">
              <label htmlFor="note" className="text-sm font-semibold">
                What changed? <span className="font-normal text-muted">(optional)</span>
              </label>
              <Input id="note" name="note" placeholder="e.g. Added storm angle" />
            </ActionForm>
          ) : companySources.length === 0 && readiness.requiredDone === 0 ? (
            <ButtonLink href={`${base}/sources`} size="lg">
              Add your sources
            </ButtonLink>
          ) : (
            <ButtonLink href={`${base}/interview`} size="lg">
              Continue the interview
            </ButtonLink>
          )}
        </div>
      </Panel>

      {outdated.length ? (
        <Panel className="flex flex-col gap-1.5 border-ballpoint px-5 py-4">
          <p className="font-semibold">
            {outdated.length} {outdated.length === 1 ? "campaign uses" : "campaigns use"} an older version of the playbook
          </p>
          <p className="text-sm text-ink-soft">
            Open each one to see which steps the new version affects, then switch it over:{" "}
            {outdated.map((c, i) => (
              <span key={c.id}>
                {i ? ", " : ""}
                <Link href={`/w/${slug}/campaigns/${c.id}`} className="font-semibold text-ballpoint hover:underline">
                  {c.name}
                </Link>{" "}
                (v{c.playbookVersion})
              </span>
            ))}
            .
          </p>
        </Panel>
      ) : null}

      {!ai && canEdit ? (
        <Panel className="flex flex-col gap-1.5 border-dashed px-5 py-4">
          <p className="font-semibold">AI drafting is off</p>
          <p className="max-w-[72ch] text-sm text-ink-soft">
            Set <code className="rounded bg-desk px-1">AI_PROVIDER=ollama</code> in <code className="rounded bg-desk px-1">web/.env.local</code> for
            a free model on this computer, or add <code className="rounded bg-desk px-1">ANTHROPIC_API_KEY</code> for Claude, then restart. It
            will read your sources and draft every section with citations. Until then, the interview and the section editors work
            by hand.
          </p>
        </Panel>
      ) : null}

      <ol className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-5">
        {steps.map((s) => (
          <li key={s.n} className="flex flex-col gap-1 bg-paper px-4 py-3.5">
            <span className="text-xs font-bold tracking-[0.1em] text-muted uppercase">Step {s.n}</span>
            <Link href={s.href} className="font-semibold hover:underline">
              {s.title}
            </Link>
            <span className="text-sm text-ink-soft">
              {s.done ? <Mark color="green" tilt={0} className="text-[13px] font-semibold">{s.status}</Mark> : s.status}
            </span>
          </li>
        ))}
      </ol>

      {canEdit && ai && companySources.length > 0 ? (
        <Panel className="flex flex-col gap-2 px-5 py-4">
          <p className="font-semibold">{run?.status === "done" ? "Sources changed? Draft again." : "Let the AI draft every section"}</p>
          <p className="max-w-[72ch] text-sm text-ink-soft">
            It reads your {companySources.length} {companySources.length === 1 ? "source" : "sources"}, fills in what they say with a
            quote for each answer, and marks guesses as inferred. Answers you confirmed are never overwritten.
          </p>
          <ActionForm
            action={draftFromSources}
            slug={slug}
            submitLabel={run?.status === "done" ? "Draft again" : "Draft the playbook"}
            pendingLabel="Reading your sources…"
            pendingNote="This usually takes one to three minutes."
          />
        </Panel>
      ) : null}

      <section className="flex flex-col gap-3" aria-labelledby="sections-h">
        <h2 id="sections-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
          Sections
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {SECTIONS.map((s, i) => {
            const sum = readiness.sections[s.key];
            const st = SECTION_STATE[sum.state];
            return (
              <Link key={s.key} href={`${base}/${s.key}`} className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-4 hover:border-line-strong">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-lg font-extrabold tracking-[-0.02em]">{s.title}</span>
                  <span className="text-xs text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                </span>
                <span className="text-sm text-ink-soft">{s.question}</span>
                <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-[13px]">
                  <span className={`rounded-mark px-2 font-bold ${st.color}`}>{st.label}</span>
                  <span className="text-muted">
                    {sum.filled} of {sum.total} answered
                    {sum.requiredTotal ? ` · ${sum.requiredDone}/${sum.requiredTotal} required` : ""}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {versions.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="versions-h">
          <h2 id="versions-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
            Versions
          </h2>
          <Panel>
            <ul>
              {versions.map((v, i) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                  <span className="font-semibold">Version {v.version}</span>
                  {i === 0 ? <Mark color="green" tilt={0} className="text-[12px] font-bold">Live</Mark> : null}
                  <span className="text-sm text-muted">{formatDate(v.createdAt)}</span>
                  <span className="text-sm text-muted">{v.readiness}% ready</span>
                  {v.note ? <span className="min-w-0 flex-1 truncate text-sm text-ink-soft">{v.note}</span> : null}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}
    </>
  );
}
