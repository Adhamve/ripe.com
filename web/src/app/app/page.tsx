import { redirect } from "next/navigation";
import { getMemberships, listWorkspaces, requireSession } from "@/lib/dal";

// Signed-in entry point: send people to their first workspace, or to onboarding.
export const instant = false;

export default async function AppEntry() {
  const session = await requireSession("/app");
  const memberships = await getMemberships(session.user.id);
  if (memberships.length === 0) redirect("/onboarding");

  const activeId = session.session.activeOrganizationId;
  const ordered = [
    ...memberships.filter((m) => m.organizationId === activeId),
    ...memberships.filter((m) => m.organizationId !== activeId),
  ];
  for (const m of ordered) {
    const [first] = await listWorkspaces(m.organizationId);
    if (first) redirect(`/w/${first.slug}/board`);
  }
  redirect("/onboarding");
}
