import { getWorkspaceContext, listWorkspaces } from "@/lib/dal";
import { Sidebar } from "./sidebar";

// Every page in a workspace depends on who is signed in, so these routes render per request.
export const instant = false;

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getWorkspaceContext(slug);
  const workspaces = await listWorkspaces(ctx.org.id);

  return (
    <div className="flex min-h-dvh flex-wrap">
      <Sidebar
        slug={slug}
        workspaceName={ctx.workspace.name}
        orgName={ctx.org.name}
        plan={ctx.org.plan}
        role={ctx.role}
        userName={ctx.user.name}
        workspaces={workspaces}
      />
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-7">{children}</main>
    </div>
  );
}
