import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export function fail(
  c: Context,
  status: ContentfulStatusCode,
  kode: string,
  pesan: string,
  extra: Record<string, unknown> = {},
) {
  return c.json({ kode, pesan, ...extra }, status);
}

export async function readJson(c: Context): Promise<Record<string, unknown>> {
  try {
    const v: unknown = await c.req.json();
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
