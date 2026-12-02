// Runs once when the server starts. Starts the sequence clock: every 30 seconds it asks the app
// to run due steps. On hosts without long-running servers, point a cron job at /api/internal/tick instead.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SEQUENCE_CLOCK === "off") return;
  const g = globalThis as unknown as { sequenceClock?: ReturnType<typeof setInterval> };
  if (g.sequenceClock) return;
  const port = process.env.PORT ?? "3000";
  const secret = process.env.CRON_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) return;
  g.sequenceClock = setInterval(() => {
    fetch(`http://127.0.0.1:${port}/api/internal/tick`, { headers: { authorization: `Bearer ${secret}` } }).catch(() => {
      // The server may still be starting, or is shutting down. The next tick tries again.
    });
  }, 30_000);
}
