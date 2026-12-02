/**
 * JSON with object keys sorted. Postgres jsonb reorders keys, so comparing values read back from the
 * database with plain JSON.stringify gives false "changed" results.
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
      : v,
  );
}

export function sameJson(a: unknown, b: unknown) {
  return stableStringify(a ?? null) === stableStringify(b ?? null);
}
