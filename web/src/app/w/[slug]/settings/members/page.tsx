import { and, asc, eq, gt } from "drizzle-orm";
import type { Metadata } from "next";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Mark } from "@/components/ui/mark";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { invitation, member, user } from "@/db/schema";
import { getWorkspaceContext } from "@/lib/dal";
import { can, isRoleName, ROLE_INFO, type RoleName } from "@/lib/permissions";
import { cancelInvite } from "../../actions";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Members" };
export const instant = false; // depends on the signed-in user

const ROLE_COLOR: Record<RoleName, "yellow" | "blue" | "green" | "gray"> = {
  owner: "yellow",
  manager: "blue",
  rep: "green",
  caller: "gray",
};

function RoleMark({ role }: { role: string | null }) {
  const r = role?.split(",")[0] ?? "";
  if (!isRoleName(r)) return <span className="text-sm">{role}</span>;
  return (
    <Mark color={ROLE_COLOR[r]} tilt={0} className="text-[13px] font-bold">
      {ROLE_INFO[r].label}
    </Mark>
  );
}

export default async function MembersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);

  if (ctx.org.plan !== "team") {
    return (
      <>
        <PageHeader title="Members" />
        <EmptyState title="Just you for now" body="The Individual plan has one user. Switch to Team to invite callers and managers." />
      </>
    );
  }

  const canInvite = can(ctx.role, { invitation: ["create"] });
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

  const [members, pending] = await Promise.all([
    db
      .select({ id: member.id, role: member.role, name: user.name, email: user.email })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, ctx.org.id))
      .orderBy(asc(member.createdAt)),
    db
      .select({ id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt })
      .from(invitation)
      .where(
        and(eq(invitation.organizationId, ctx.org.id), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date())),
      )
      .orderBy(asc(invitation.createdAt)),
  ]);

  return (
    <>
      <PageHeader title="Members" />
      <p className="-mt-3 max-w-[64ch] text-[15px] text-ink-soft">
        Everyone at {ctx.org.name}. Members can open every client workspace; what they can do depends on their role.
      </p>

      {canInvite ? (
        <Panel className="flex flex-col gap-4 p-5">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Invite someone</h2>
          <InviteForm slug={slug} />
        </Panel>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Team ({members.length})</h2>
        <Panel>
          <ul>
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                <Avatar name={m.name} size={34} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">
                    {m.name}
                    {m.email === ctx.user.email ? <span className="font-normal text-muted"> (you)</span> : null}
                  </span>
                  <span className="truncate text-sm text-muted">{m.email}</span>
                </span>
                <RoleMark role={m.role} />
              </li>
            ))}
          </ul>
        </Panel>
      </section>

      {pending.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Waiting to join ({pending.length})</h2>
          <Panel>
            <ul>
              {pending.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{inv.email}</span>
                    <span className="text-sm text-muted">
                      Expires {inv.expiresAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </span>
                  <RoleMark role={inv.role} />
                  <CopyButton value={`${base}/invite/${inv.id}`} />
                  {can(ctx.role, { invitation: ["cancel"] }) ? (
                    <form action={cancelInvite}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="invitationId" value={inv.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Cancel
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">What each role can do</h2>
        <Panel>
          <dl>
            {(Object.keys(ROLE_INFO) as RoleName[]).map((r) => (
              <div key={r} className="flex flex-wrap items-baseline gap-3 border-b border-desk px-4 py-3 last:border-b-0">
                <dt className="w-24">
                  <RoleMark role={r} />
                </dt>
                <dd className="min-w-0 flex-1 text-sm text-ink-soft">{ROLE_INFO[r].description}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </section>
    </>
  );
}
