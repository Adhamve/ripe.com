import { z } from "zod";
import { APP_NAME } from "@/lib/brand";
import "./schemas"; // registers every schema with an id in z.globalRegistry

const ref = (id: string) => ({ $ref: `#/components/schemas/${id}` });
const arrayOf = (id: string) => ({ type: "array", items: ref(id) });
const ok = (description: string, schema: object) => ({ description, content: { "application/json": { schema } } });
const err = (description: string) => ok(description, ref("Error"));

const slugParam = { name: "slug", in: "path", required: true, description: "Workspace slug, e.g. summit-roofing-k3f9.", schema: { type: "string" } };
const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
const common = {
  "401": err("Not signed in."),
  "404": err("Workspace not found, or you aren't a member of it."),
};

/** The OpenAPI 3.1 document for /api/v1, built from the Zod schemas in ./schemas. */
export function buildOpenApi() {
  const { schemas } = z.toJSONSchema(z.globalRegistry, { uri: (id) => `#/components/schemas/${id}` }) as {
    schemas: Record<string, Record<string, unknown>>;
  };
  for (const s of Object.values(schemas)) delete s.$schema;

  return {
    openapi: "3.1.0",
    info: {
      title: `${APP_NAME} API`,
      version: "1.0.0",
      description: [
        "REST API for workspaces, leads and the Sales Playbook.",
        "",
        "**Authentication:** sign in to the app in this browser first. Requests use your session cookie, so \"Try it out\" works here directly. API keys for server-to-server use are planned.",
        "",
        "**Permissions** follow your role: owners and managers can do everything below, reps can read and create leads, callers can read and update leads.",
      ].join("\n"),
    },
    servers: [{ url: "/api/v1" }],
    tags: [
      { name: "Workspaces", description: "One workspace per client (Team plan) or per company (Individual plan)." },
      { name: "Leads", description: "People to call or write to. Status changes are logged in the lead's history." },
      { name: "Playbook", description: "What the company taught the AI during orientation, with a source on every answer." },
    ],
    security: [{ sessionCookie: [] }],
    paths: {
      "/workspaces": {
        get: { tags: ["Workspaces"], summary: "List your workspaces", responses: { "200": ok("Workspaces you can open.", arrayOf("Workspace")), "401": common["401"] } },
      },
      "/workspaces/{slug}/leads": {
        get: {
          tags: ["Leads"],
          summary: "List leads",
          parameters: [slugParam, { name: "status", in: "query", required: false, description: "Only leads with this status.", schema: ref("LeadStatus") }],
          responses: { "200": ok("Leads, highest fit first.", arrayOf("Lead")), "400": err("Unknown status."), ...common },
        },
        post: {
          tags: ["Leads"],
          summary: "Add a lead",
          parameters: [slugParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("LeadCreate") } } },
          responses: { "201": ok("The new lead.", ref("Lead")), "400": err("Invalid body."), "403": err("Your role can't add leads."), ...common },
        },
      },
      "/workspaces/{slug}/leads/{id}": {
        get: { tags: ["Leads"], summary: "Get a lead", parameters: [slugParam, idParam], responses: { "200": ok("The lead.", ref("Lead")), ...common } },
        patch: {
          tags: ["Leads"],
          summary: "Update a lead",
          description: "Change the status, why-now line or next step. A status change is recorded in the lead's activity history.",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("LeadUpdate") } } },
          responses: { "200": ok("The updated lead.", ref("Lead")), "400": err("Invalid body."), "403": err("Your role can't change leads."), ...common },
        },
      },
      "/workspaces/{slug}/playbook": {
        get: { tags: ["Playbook"], summary: "Get the working playbook", parameters: [slugParam], responses: { "200": ok("Readiness and every field with its answers and sources.", ref("Playbook")), ...common } },
      },
      "/workspaces/{slug}/playbook/versions/latest": {
        get: {
          tags: ["Playbook"],
          summary: "Get the published playbook",
          description: "The live version campaigns use. Inferred answers are never included.",
          parameters: [slugParam],
          responses: { "200": ok("The latest published version.", ref("PlaybookVersion")), ...common },
        },
      },
      "/workspaces/{slug}/sources": {
        get: { tags: ["Playbook"], summary: "List sources", parameters: [slugParam], responses: { "200": ok("Website pages, documents and notes.", arrayOf("Source")), ...common } },
      },
    },
    components: {
      schemas,
      securitySchemes: {
        sessionCookie: { type: "apiKey", in: "cookie", name: "better-auth.session_token", description: "Set when you sign in to the app." },
      },
    },
  };
}
