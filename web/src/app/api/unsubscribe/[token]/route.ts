import { unsubscribe } from "@/lib/sending/unsubscribe";

/**
 * One-click unsubscribe (RFC 8058). Mail apps POST here from the List-Unsubscribe header.
 * A GET (someone opening the link) goes to the page, which asks before unsubscribing.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await unsubscribe(token, "one-click");
  return row ? new Response("Unsubscribed.", { status: 200 }) : new Response("This link isn't valid.", { status: 404 });
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return Response.redirect(new URL(`/u/${token}`, req.url), 303);
}
