import "server-only";
import { db } from "@/db";
import { pipelineStage, workspace } from "@/db/schema";

export function slugify(value: string, max = 40) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, max)
    .replace(/^-+|-+$/g, "");
}

/** URL-safe and globally unique, e.g. "summit-roofing-k3f9". */
export function uniqueSlug(name: string) {
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${slugify(name) || "workspace"}-${suffix}`;
}

const DEFAULT_STAGES = [
  { key: "new", label: "New lead", color: "gray" },
  { key: "contacted", label: "Contacted", color: "blue" },
  { key: "booked", label: "Meeting booked", color: "green", isWon: false },
  { key: "won", label: "Won", color: "green", isWon: true },
  { key: "lost", label: "Lost", color: "pink", isLost: true },
];

export async function createWorkspace(organizationId: string, name: string, industry?: string | null) {
  return db.transaction(async (tx) => {
    const [ws] = await tx
      .insert(workspace)
      .values({ organizationId, name, slug: uniqueSlug(name), industry: industry || null })
      .returning();
    await tx.insert(pipelineStage).values(
      DEFAULT_STAGES.map((s, i) => ({
        workspaceId: ws.id,
        key: s.key,
        label: s.label,
        color: s.color,
        position: i,
        isWon: s.isWon ?? false,
        isLost: s.isLost ?? false,
      })),
    );
    return ws;
  });
}
