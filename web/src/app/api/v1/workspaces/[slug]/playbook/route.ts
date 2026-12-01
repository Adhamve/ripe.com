import { apiWorkspace, json } from "@/lib/api/http";
import { getPlaybook } from "@/lib/playbook/data";
import { FIELDS } from "@/lib/playbook/registry";
import { fieldState } from "@/lib/playbook/state";

/** GET /api/v1/workspaces/{slug}/playbook: the working playbook with readiness and sources for every answer. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;

  const { byField, readiness } = await getPlaybook(r.ctx.workspace.id);
  return json({
    readiness: {
      percent: readiness.percent,
      requiredDone: readiness.requiredDone,
      requiredTotal: readiness.requiredTotal,
      ready: readiness.ready,
    },
    fields: FIELDS.map((def) => {
      const entries = byField.get(def.key) ?? [];
      return {
        key: def.key,
        section: def.section,
        label: def.label,
        type: def.type,
        required: Boolean(def.required),
        state: fieldState(def, entries),
        entries: entries.map((e) => ({ id: e.id, value: e.value, status: e.status, citations: e.citations })),
      };
    }),
  });
}
