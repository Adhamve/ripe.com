import "server-only";
import { auth } from "@/lib/auth";
import { findWorkspaceForUser } from "@/lib/dal";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export function apiError(status: number, error: string) {
  return Response.json({ error }, { status });
}

type WorkspaceCtx = NonNullable<Awaited<ReturnType<typeof findWorkspaceForUser>>> & { userId: string; userEmail: string };

/**
 * Authenticate an API request (session cookie) and resolve the workspace in the URL.
 * Returns a ready-made error response when the caller isn't signed in or isn't a member.
 */
export async function apiWorkspace(req: Request, slug: string): Promise<{ ctx: WorkspaceCtx } | { response: Response }> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return { response: apiError(401, "Sign in first. The API uses your session cookie.") };
  const found = await findWorkspaceForUser(slug, session.user.id);
  if (!found) return { response: apiError(404, "Workspace not found.") };
  return { ctx: { ...found, userId: session.user.id, userEmail: session.user.email } };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

export function iso(d: Date | null | undefined) {
  return d ? d.toISOString() : null;
}
