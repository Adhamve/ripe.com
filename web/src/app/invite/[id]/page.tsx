import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { Mark } from "@/components/ui/mark";
import { Wordmark } from "@/components/ui/misc";
import { db } from "@/db";
import { invitation, organization, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getSession } from "@/lib/dal";
import { isRoleName, ROLE_INFO } from "@/lib/permissions";

export const metadata: Metadata = { title: "Join your team" };
export const instant = false;

async function acceptInvite(formData: FormData) {
  "use server";
  const invitationId = String(formData.get("invitationId") ?? "");
  const requestHeaders = await headers();
  const result = await auth.api.acceptInvitation({ body: { invitationId }, headers: requestHeaders });
  const organizationId = result?.member?.organizationId;
  if (organizationId) {
    await auth.api.setActiveOrganization({ body: { organizationId }, headers: requestHeaders });
  }
  redirect("/app");
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <Wordmark size={34} />
      <div className="flex w-full max-w-[460px] flex-col gap-4 rounded-2xl border border-line bg-paper p-6 sm:p-8">{children}</div>
    </div>
  );
}

export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [invite] = await db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      orgName: organization.name,
      inviterName: user.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(invitation.organizationId, organization.id))
    .innerJoin(user, eq(invitation.inviterId, user.id))
    .where(eq(invitation.id, id))
    .limit(1);

  if (!invite || invite.status !== "pending" || invite.expiresAt < new Date()) {
    return (
      <Shell>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em]">This invite no longer works</h1>
        <p className="text-[15px] text-ink-soft">
          It may have expired, been used, or been cancelled. Ask whoever invited you to send a new link.
        </p>
      </Shell>
    );
  }

  const role = invite.role?.split(",")[0] ?? "";
  const roleLabel = isRoleName(role) ? ROLE_INFO[role].label : role;
  const next = `/invite/${invite.id}`;
  const session = await getSession();

  const intro = (
    <>
      <h1 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
        Join {invite.orgName}
      </h1>
      <p className="text-[15px] text-ink-soft">
        {invite.inviterName} invited <b>{invite.email}</b> to join as <Mark tilt={0} className="font-bold">{roleLabel}</Mark>.
      </p>
    </>
  );

  if (!session) {
    return (
      <Shell>
        {intro}
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink href={`/sign-up?next=${encodeURIComponent(next)}&email=${encodeURIComponent(invite.email)}`}>
            Create account
          </ButtonLink>
          <ButtonLink href={`/sign-in?next=${encodeURIComponent(next)}&email=${encodeURIComponent(invite.email)}`} variant="secondary">
            I have an account
          </ButtonLink>
        </div>
      </Shell>
    );
  }

  if (session.user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return (
      <Shell>
        {intro}
        <p className="rounded-[10px] bg-danger-soft px-3.5 py-3 text-sm text-danger">
          You&apos;re signed in as {session.user.email}. Sign out, then sign in or create an account with {invite.email}.
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      {intro}
      <form action={acceptInvite}>
        <input type="hidden" name="invitationId" value={invite.id} />
        <Button type="submit" size="lg" className="w-full">
          Join {invite.orgName}
        </Button>
      </form>
    </Shell>
  );
}
