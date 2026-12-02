import { timingSafeEqual } from "node:crypto";
import { kickSequences } from "@/lib/sending/runner";

/**
 * GET /api/internal/tick: run due sequence steps (send emails, queue calls).
 * Called every 30 seconds by src/instrumentation.ts while the server runs, or by a cron job in production.
 * Protected by CRON_SECRET (falls back to BETTER_AUTH_SECRET locally). Not part of the public API.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.BETTER_AUTH_SECRET || "";
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  const result = await kickSequences();
  return Response.json(result);
}
