import { buildOpenApi } from "@/lib/api/openapi";

/** GET /api/v1/openapi.json: the OpenAPI 3.1 document behind /docs/api. */
export function GET() {
  return Response.json(buildOpenApi());
}
