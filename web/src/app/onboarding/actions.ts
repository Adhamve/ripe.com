"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getMemberships, getSession, listWorkspaces } from "@/lib/dal";
import { createWorkspace, uniqueSlug } from "@/lib/workspaces";

export type OnboardingState = { error?: string; fields?: Record<string, string> } | undefined;

export async function completeOnboarding(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/onboarding");

  const plan = formData.get("plan") === "team" ? "team" : "individual";
  const accountName = String(formData.get("accountName") ?? "").trim();
  const workspaceName = plan === "team" ? String(formData.get("workspaceName") ?? "").trim() : accountName;
  const industry = String(formData.get("industry") ?? "").trim() || null;

  const fields: Record<string, string> = {};
  if (accountName.length < 2) {
    fields.accountName = plan === "team" ? "Enter your agency's name." : "Enter your company's name.";
  }
  if (plan === "team" && workspaceName.length < 2) fields.workspaceName = "Enter the name of your first client.";
  if (Object.keys(fields).length) return { fields };

  const requestHeaders = await headers();

  // If they already created an account but stopped before a workspace, reuse it.
  const memberships = await getMemberships(session.user.id);
  let organizationId = memberships.find((m) => m.role.split(",").includes("owner"))?.organizationId;

  if (!organizationId) {
    try {
      const org = await auth.api.createOrganization({
        body: { name: accountName, slug: uniqueSlug(accountName), plan } as {
          name: string;
          slug: string;
          plan: string;
        },
        headers: requestHeaders,
      });
      organizationId = org?.id;
    } catch (error) {
      console.error("[onboarding] createOrganization failed", error);
    }
    if (!organizationId) return { error: "We couldn't create your account. Try again in a moment." };
  } else {
    const [existing] = await listWorkspaces(organizationId);
    if (existing) redirect(`/w/${existing.slug}/board`);
  }

  await auth.api.setActiveOrganization({ body: { organizationId }, headers: requestHeaders });
  const ws = await createWorkspace(organizationId, workspaceName, industry);
  redirect(`/w/${ws.slug}/board`);
}
