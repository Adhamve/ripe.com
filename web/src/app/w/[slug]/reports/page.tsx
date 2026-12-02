import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Mark, MarginNote } from "@/components/ui/mark";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { STATUS_MARK } from "@/lib/campaigns/status";
import { getWorkspaceContext } from "@/lib/dal";
import { campaignReport, teamReport } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };
export const instant = false; // depends on the signed-in user

/** A number with a highlighter bar behind it, scaled to the column's largest value. */
function Bar({ value, max, color = "bg-hl-yellow", suffix = "" }: { value: number; max: number; color?: string; suffix?: string }) {
  const w = max ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <span className="relative inline-flex min-w-16 items-center">
      <span aria-hidden className={`absolute inset-y-0.5 left-0 rounded-mark ${color} opacity-70`} style={{ width: value ? `${w}%` : 0 }} />
      <span className="relative px-1.5 font-semibold tabular-nums">
        {value}
        {suffix}
      </span>
    </span>
  );
}

function Th({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <th className={`px-3 py-2 text-left text-[12px] font-semibold whitespace-nowrap text-muted ${className}`}>{children}</th>;
}

export default async function ReportsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const [campaigns, team] = await Promise.all([campaignReport(ctx.workspace.id), teamReport(ctx.workspace.id, 30)]);
  const max = (k: keyof (typeof campaigns)[number]) => Math.max(0, ...campaigns.map((c) => Number(c[k]) || 0));
  const tmax = (k: keyof (typeof team)[number]) => Math.max(0, ...team.map((t) => Number(t[k]) || 0));
  const totals = campaigns.reduce(
    (a, c) => ({ sent: a.sent + c.sent, replies: a.replies + c.replies, positive: a.positive + c.positive, meetings: a.meetings + c.meetings }),
    { sent: 0, replies: 0, positive: 0, meetings: 0 },
  );

  return (
    <>
      <PageHeader title="Reports" note={<MarginNote>What each campaign and each person is producing.</MarginNote>} />

      <div className="-mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["Emails sent", totals.sent, "yellow"],
            ["Replies", totals.replies, "blue"],
            ["Positive replies", totals.positive, "green"],
            ["Meetings booked", totals.meetings, "pink"],
          ] as const
        ).map(([label, n, color]) => (
          <Panel key={label} className="flex flex-col gap-1 p-4">
            <span className="text-[13px] text-muted">{label}</span>
            <Mark color={color} tilt={0} className="self-start font-display text-3xl font-extrabold tabular-nums">
              {n}
            </Mark>
          </Panel>
        ))}
      </div>

      <section className="flex flex-col gap-2.5" aria-labelledby="by-campaign">
        <h2 id="by-campaign" className="font-display text-xl font-extrabold tracking-[-0.02em]">
          By campaign
        </h2>
        {campaigns.length === 0 ? (
          <EmptyState title="No campaigns yet" body="Results appear here once a campaign starts sending." />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <Th>Campaign</Th>
                  <Th>Leads</Th>
                  <Th>Sent</Th>
                  <Th>Replies</Th>
                  <Th>Reply rate</Th>
                  <Th>Positive</Th>
                  <Th>Meetings</Th>
                  <Th>Calls (talked)</Th>
                  <Th>Unsubscribed</Th>
                  <Th>Bounced</Th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id} className="border-b border-desk last:border-b-0">
                    <td className="px-3 py-2.5">
                      <Link href={`/w/${slug}/campaigns/${c.id}`} className="font-semibold hover:underline">
                        {c.name}
                      </Link>
                      <span className="ml-2 text-[12px] text-muted">{STATUS_MARK[c.status]?.label}</span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{c.enrolled}</td>
                    <td className="px-3 py-2.5">
                      <Bar value={c.sent} max={max("sent")} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Bar value={c.replies} max={max("replies")} color="bg-hl-blue" />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{c.emailed ? `${c.replyRate}%` : "—"}</td>
                    <td className="px-3 py-2.5">
                      <Bar value={c.positive} max={max("positive")} color="bg-hl-green" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Bar value={c.meetings} max={max("meetings")} color="bg-hl-pink" />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {c.calls} <span className="text-muted">({c.connects})</span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{c.unsubscribed}</td>
                    <td className={`px-3 py-2.5 tabular-nums ${c.bounced ? "text-danger" : ""}`}>{c.bounced}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
        <p className="text-[12.5px] text-muted">
          Reply rate is the share of emailed leads who wrote back (out-of-office and bounces don&apos;t count). Positive means interested or asking a question.
          Meetings are leads from the campaign who are booked now.
        </p>
      </section>

      <section className="flex flex-col gap-2.5" aria-labelledby="by-person">
        <h2 id="by-person" className="font-display text-xl font-extrabold tracking-[-0.02em]">
          By person, last 30 days
        </h2>
        {team.length === 0 ? (
          <EmptyState title="No calls or answers yet" body="Calls logged on the Today page and replies answered in the Inbox show up here." />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <Th>Person</Th>
                  <Th>Calls</Th>
                  <Th>Talked</Th>
                  <Th>Talk rate</Th>
                  <Th>Meetings booked</Th>
                  <Th>Replies answered</Th>
                </tr>
              </thead>
              <tbody>
                {team.map((t) => (
                  <tr key={t.userId} className="border-b border-desk last:border-b-0">
                    <td className="px-3 py-2.5 font-semibold">{t.name}</td>
                    <td className="px-3 py-2.5">
                      <Bar value={t.calls} max={tmax("calls")} />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{t.connects}</td>
                    <td className="px-3 py-2.5 tabular-nums">{t.calls ? `${t.connectRate}%` : "—"}</td>
                    <td className="px-3 py-2.5">
                      <Bar value={t.booked} max={tmax("booked")} color="bg-hl-pink" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Bar value={t.answered} max={tmax("answered")} color="bg-hl-blue" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </section>
    </>
  );
}
