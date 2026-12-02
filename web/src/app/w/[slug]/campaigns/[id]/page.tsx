import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { Mark, MarginNote } from "@/components/ui/mark";
import { PageHeader, Panel } from "@/components/ui/misc";
import { aiEnabled, aiModelName } from "@/lib/ai/client";
import { changedFields, offeringsOf } from "@/lib/campaigns/defaults";
import { buildMap, diffMaps, mapStats } from "@/lib/campaigns/map";
import { BRANCHES, CHANNEL_LABEL, PURPOSE_LABEL, PURPOSES, SETTINGS, STEP_CHANNELS } from "@/lib/campaigns/plan";
import { approvalProblems, getCampaign, latestPlaybook, listMessages, listRevisions, playbookAt } from "@/lib/campaigns/service";
import { STATUS_MARK } from "@/lib/campaigns/status";
import { getWorkspaceContext } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { FIELD_BY_KEY } from "@/lib/playbook/registry";
import { ActionForm } from "../../playbook/action-form";
import {
  addStep,
  approveCampaign,
  askAi,
  removeStep,
  revertTo,
  saveBasics,
  setAudienceKind,
  setOption,
  toggleChannel,
  updateStep,
  usePlaybookVersion,
} from "../actions";
import { DraftsPanel } from "./drafts-panel";
import { SendingPanel } from "./sending-panel";
import { MapView } from "./map-view";

export const instant = false; // depends on the signed-in user

export const metadata: Metadata = { title: "Campaign" };

const BRANCH_TEXT = { always: "Always", if_accepted: "If accepted", if_not_accepted: "If not accepted" } as const;

function Hidden({ slug, id }: { slug: string; id: string }) {
  return (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="campaignId" value={id} />
    </>
  );
}

function Segment({
  slug,
  id,
  action,
  name,
  value,
  current,
  label,
  disabled,
  extra,
}: {
  slug: string;
  id: string;
  action: (fd: FormData) => Promise<void>;
  name: string;
  value: string;
  current: boolean;
  label: string;
  disabled?: boolean;
  extra?: Record<string, string>;
}) {
  return (
    <form action={action}>
      <Hidden slug={slug} id={id} />
      {Object.entries(extra ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input type="hidden" name={name} value={value} />
      <button
        type="submit"
        aria-pressed={current}
        disabled={disabled}
        className={`min-h-9 rounded-md px-3 text-[13px] whitespace-nowrap ${
          current ? "bg-ink font-semibold text-white" : "text-ink hover:bg-paper"
        } disabled:cursor-not-allowed disabled:opacity-40 ${disabled ? "" : "cursor-pointer"}`}
      >
        {label}
      </button>
    </form>
  );
}

export default async function CampaignPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await getWorkspaceContext(slug);
  const c = await getCampaign(ctx.workspace.id, id);
  if (!c) notFound();
  const canEdit = can(ctx.role, { campaign: ["update"] });
  const canApprove = can(ctx.role, { campaign: ["approve"] });
  const plan = c.plan;

  const [revisions, messages, pb] = await Promise.all([listRevisions(c.id), listMessages(c.id), latestPlaybook(ctx.workspace.id)]);
  const nodes = buildMap(plan);
  const previous = revisions.find((r) => r.revision === c.revision - 1);
  const diff = diffMaps(previous ? buildMap(previous.plan) : null, nodes);
  const stats = mapStats(plan, nodes);

  // Impact preview: a newer published playbook changes some sections; highlight the steps that use them.
  let affected: string[] = [];
  let changedSections: string[] = [];
  const newer = pb && pb.version > c.playbookVersion ? pb : null;
  if (newer) {
    const old = await playbookAt(ctx.workspace.id, c.playbookVersion);
    const sections = new Set(changedFields(old ?? {}, newer.snapshot).map((k) => FIELD_BY_KEY.get(k)?.section).filter(Boolean) as string[]);
    changedSections = [...sections];
    affected = nodes.filter((n) => n.uses.some((u) => sections.has(u))).map((n) => n.id);
  }

  const status = STATUS_MARK[c.status];
  const problems = approvalProblems(plan);
  const offerings = pb ? offeringsOf(pb.snapshot) : [];
  const home = plan.audience.kind === "homeowners";
  const lastChange = revisions[0];

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/w/${slug}/campaigns`} className="text-sm font-semibold text-ballpoint hover:underline">
          ← Campaigns
        </Link>
        <PageHeader
          title={c.name}
          note={<MarginNote>{plan.goal}</MarginNote>}
          actions={
            <>
              <Mark color={status.color} tilt={0} className="font-bold">
                {status.label}
              </Mark>
              <span className="text-sm text-muted">Playbook v{c.playbookVersion} · version {c.revision}</span>
            </>
          }
        />
      </div>

      {newer ? (
        <Panel className="flex flex-wrap items-center gap-3 border-ballpoint px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="font-semibold">Playbook version {newer.version} is published. This plan uses version {c.playbookVersion}.</p>
            <p className="text-sm text-ink-soft">
              {changedSections.length
                ? `It changes ${changedSections.length} ${changedSections.length === 1 ? "section" : "sections"}. ${affected.length} ${affected.length === 1 ? "step uses" : "steps use"} them, shown in blue on the map.`
                : "No section this plan uses has changed."}
            </p>
          </div>
          {canEdit ? (
            <form action={usePlaybookVersion}>
              <Hidden slug={slug} id={c.id} />
              <Button type="submit">Use version {newer.version}</Button>
            </form>
          ) : null}
        </Panel>
      ) : null}

      {canEdit ? (
        <Panel className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Who you reach</span>
              <div className="flex flex-wrap gap-0.5 rounded-lg bg-desk p-[3px]">
                {(["businesses", "homeowners"] as const).map((k) => (
                  <Segment key={k} slug={slug} id={c.id} action={setAudienceKind} name="kind" value={k} current={plan.audience.kind === k} label={k === "businesses" ? "Businesses" : "Homeowners"} />
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Channels</span>
              <div className="flex flex-wrap gap-0.5 rounded-lg bg-desk p-[3px]">
                {(["email", "phone", "linkedin"] as const).map((ch) => (
                  <Segment
                    key={ch}
                    slug={slug}
                    id={c.id}
                    action={toggleChannel}
                    name="channel"
                    value={ch}
                    current={plan.channels[ch]}
                    label={ch === "email" ? "Email" : ch === "phone" ? "Calls" : "LinkedIn"}
                    disabled={ch === "linkedin" && home}
                  />
                ))}
              </div>
            </div>
            {SETTINGS.map((s) => (
              <div key={s.key} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">{s.label}</span>
                <div className="flex flex-wrap gap-0.5 rounded-lg bg-desk p-[3px]">
                  {s.options.map(([v, label]) => (
                    <Segment key={v} slug={slug} id={c.id} action={setOption} name="value" value={v} current={plan[s.key] === v} label={label} extra={{ key: s.key }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[12.5px] text-muted">Changing channels rebuilds the sequence from the defaults. Every change is saved as a new version you can go back to.</p>
        </Panel>
      ) : null}

      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-paper px-4 py-2.5 text-sm">
        <span>
          <b className="tabular-nums">{stats.steps}</b> steps on the map
        </span>
        <span>
          <b className="tabular-nums">{stats.research}</b> research steps per lead
        </span>
        <span>
          Up to <b className="tabular-nums">{stats.touches}</b> touches per person over <b className="tabular-nums">{stats.lastDay}</b> days
        </span>
        <span>
          Target <b className="tabular-nums">{plan.targetLeads}</b> leads
          {plan.meetingGoal ? (
            <>
              , <b className="tabular-nums">{plan.meetingGoal}</b> meetings
            </>
          ) : null}
        </span>
      </div>

      <Panel className="p-4">
        <MapView nodes={nodes} added={[...diff.added]} changed={[...diff.changed]} affected={affected} />
        {lastChange && lastChange.revision > 1 ? (
          <p className="mt-3 text-[13px] text-ink-soft">
            <b>Last change{lastChange.author === "ai" ? " (by AI)" : ""}:</b> {lastChange.summary.join(" · ")}
          </p>
        ) : null}
      </Panel>

      <DraftsPanel slug={slug} campaignId={c.id} workspaceId={ctx.workspace.id} canEdit={canEdit} />
      <SendingPanel slug={slug} campaign={c} canApprove={canApprove} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-2.5" aria-labelledby="seq-h">
            <h2 id="seq-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Sequence
            </h2>
            <Panel>
              {plan.sequence.length === 0 ? <p className="px-4 py-4 text-sm text-muted">No steps. Turn on a channel or add a step.</p> : null}
              <ul>
                {plan.sequence.map((s) => (
                  <li key={`${s.id}-${c.revision}`} className="border-b border-desk px-4 py-3 last:border-b-0">
                    {canEdit ? (
                      <form action={updateStep} className="flex flex-wrap items-end gap-2.5">
                        <Hidden slug={slug} id={c.id} />
                        <input type="hidden" name="stepId" value={s.id} />
                        <label className="flex flex-col gap-1 text-[12px] font-semibold">
                          Day
                          <Input name="day" type="number" min={0} max={90} defaultValue={s.day} className="min-h-9 w-20" />
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] font-semibold">
                          Channel
                          <Select name="channel" defaultValue={s.channel} className="min-h-9 w-44">
                            {STEP_CHANNELS.filter((ch) => (ch.startsWith("linkedin") ? !home : true)).map((ch) => (
                              <option key={ch} value={ch}>
                                {CHANNEL_LABEL[ch]}
                              </option>
                            ))}
                          </Select>
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] font-semibold">
                          Purpose
                          <Select name="purpose" defaultValue={s.purpose} className="min-h-9 w-40">
                            {PURPOSES.map((p) => (
                              <option key={p} value={p}>
                                {PURPOSE_LABEL[p]}
                              </option>
                            ))}
                          </Select>
                        </label>
                        {plan.channels.linkedin ? (
                          <label className="flex flex-col gap-1 text-[12px] font-semibold">
                            When
                            <Select name="branch" defaultValue={s.branch} className="min-h-9 w-40">
                              {BRANCHES.map((b) => (
                                <option key={b} value={b}>
                                  {BRANCH_TEXT[b]}
                                </option>
                              ))}
                            </Select>
                          </label>
                        ) : null}
                        <Button type="submit" size="sm" variant="secondary">
                          Save
                        </Button>
                        <Button type="submit" size="sm" variant="ghost" formAction={removeStep}>
                          Remove
                        </Button>
                      </form>
                    ) : (
                      <p className="text-sm">
                        <b>Day {s.day}</b> · {CHANNEL_LABEL[s.channel]} · {PURPOSE_LABEL[s.purpose]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
                  <span className="text-sm font-semibold">Add a step:</span>
                  {(["email", "call", ...(home ? [] : (["linkedin_message"] as const))] as const).map((ch) => (
                    <form key={ch} action={addStep}>
                      <Hidden slug={slug} id={c.id} />
                      <input type="hidden" name="channel" value={ch} />
                      <Button type="submit" size="sm" variant="secondary">
                        + {CHANNEL_LABEL[ch]}
                      </Button>
                    </form>
                  ))}
                </div>
              ) : null}
            </Panel>
          </section>

          <section className="flex flex-col gap-2.5" aria-labelledby="aud-h">
            <h2 id="aud-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Goal and audience
            </h2>
            <Panel className="p-4">
              <form action={saveBasics} className="flex flex-col gap-3" key={`basics-${c.revision}`}>
                <Hidden slug={slug} id={c.id} />
                <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="goal">Goal</Label>
                    <Input id="goal" name="goal" defaultValue={plan.goal} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="offering">Offering</Label>
                    <Select id="offering" name="offering" defaultValue={plan.offering}>
                      <option value="">Not set</option>
                      {[...new Set([...offerings, plan.offering].filter(Boolean))].map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="language">Language</Label>
                    <Input id="language" name="language" defaultValue={plan.language} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="segments">{home ? "Segments" : "Industries"}</Label>
                    <Textarea id="segments" name="segments" rows={3} defaultValue={plan.audience.segments.join("\n")} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="regions">Regions</Label>
                    <Textarea id="regions" name="regions" rows={3} defaultValue={plan.audience.regions.join("\n")} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="titles">{home ? "Who to contact" : "Titles"}</Label>
                    <Textarea id="titles" name="titles" rows={2} defaultValue={plan.audience.titles.join("\n")} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="exclusions">Exclude</Label>
                    <Textarea id="exclusions" name="exclusions" rows={2} defaultValue={plan.audience.exclusions.join("\n")} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="size">Size</Label>
                    <Input id="size" name="size" defaultValue={plan.audience.size} />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="targetLeads">Leads</Label>
                      <Input id="targetLeads" name="targetLeads" type="number" min={10} max={5000} defaultValue={plan.targetLeads} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="meetingGoal">Meetings</Label>
                      <Input id="meetingGoal" name="meetingGoal" type="number" min={0} max={1000} defaultValue={plan.meetingGoal} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="dailyEmails">Emails/day</Label>
                      <Input id="dailyEmails" name="dailyEmails" type="number" min={5} max={500} defaultValue={plan.dailyEmails} />
                    </div>
                  </div>
                </fieldset>
                {canEdit ? (
                  <div>
                    <Button type="submit" size="sm">
                      Save goal and audience
                    </Button>
                  </div>
                ) : null}
              </form>
            </Panel>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-2.5" aria-labelledby="ai-h">
            <h2 id="ai-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Ask the AI
            </h2>
            <Panel className="flex flex-col gap-3 p-4">
              {messages.length ? (
                <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
                  {messages.slice(-12).map((m) => (
                    <li
                      key={m.id}
                      className={`max-w-[90%] rounded-xl px-3 py-2 text-[14px] ${
                        m.role === "user" ? "self-end bg-ink text-white" : "self-start bg-desk font-note text-[15.5px] text-ballpoint italic"
                      }`}
                    >
                      {m.content}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">Describe a change in plain words, like &ldquo;add a call two days after the first email&rdquo; or &ldquo;make it Arabic for Saudi Arabia&rdquo;. You can undo anything below.</p>
              )}
              {canEdit ? (
                aiEnabled() ? (
                  <ActionForm action={askAi} slug={slug} submitLabel="Change the plan" pendingLabel="Thinking…" pendingNote={`Using ${aiModelName()}. Local models can take a minute.`}>
                    <input type="hidden" name="campaignId" value={c.id} />
                    <label htmlFor="message" className="sr-only">
                      What should change?
                    </label>
                    <Textarea id="message" name="message" rows={2} required placeholder="What should change?" />
                  </ActionForm>
                ) : (
                  <p className="text-sm text-muted">AI is off. Set AI_PROVIDER=ollama in web/.env.local and restart.</p>
                )
              ) : null}
            </Panel>
          </section>

          <section className="flex flex-col gap-2.5" aria-labelledby="hist-h">
            <h2 id="hist-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              What changed
            </h2>
            <Panel>
              <ol>
                {revisions.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 border-b border-desk px-4 py-3 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <b>Version {r.revision}</b>
                      <span className="text-muted">
                        {r.author === "ai" ? "by AI" : r.author === "system" ? "created" : "by you"} ·{" "}
                        {r.createdAt.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </span>
                      {r.revision === c.revision ? (
                        <Mark tilt={0} className="text-[11px] font-bold">
                          Current
                        </Mark>
                      ) : canEdit ? (
                        <form action={revertTo} className="ml-auto">
                          <Hidden slug={slug} id={c.id} />
                          <input type="hidden" name="revision" value={r.revision} />
                          <button type="submit" className="cursor-pointer text-[13px] font-semibold text-ballpoint hover:underline">
                            Go back to this
                          </button>
                        </form>
                      ) : null}
                    </div>
                    <ul className="flex flex-col gap-0.5 text-[13px] text-ink-soft">
                      {r.summary.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </Panel>
          </section>

          <section className="flex flex-col gap-2.5" aria-labelledby="ap-h">
            <h2 id="ap-h" className="font-display text-xl font-extrabold tracking-[-0.02em]">
              Approval
            </h2>
            <Panel className="flex flex-col gap-2 p-4">
              {c.status !== "draft" ? (
                <p className="text-sm">
                  Approved{c.approvedAt ? ` on ${c.approvedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}. Any change sends it back to draft and pauses sending.
                </p>
              ) : problems.length ? (
                <ul className="list-disc pl-5 text-sm text-ink-soft">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">The plan is complete. Approving it locks this version; then choose a mailbox and start sending.</p>
              )}
              {canApprove && c.status === "draft" ? (
                <ActionForm action={approveCampaign} slug={slug} submitLabel="Approve this plan" pendingLabel="Approving…" disabled={problems.length > 0}>
                  <input type="hidden" name="campaignId" value={c.id} />
                </ActionForm>
              ) : null}
            </Panel>
          </section>
        </div>
      </div>
    </>
  );
}
