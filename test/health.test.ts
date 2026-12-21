import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app } from "../src/worker/index";

describe("health", () => {
  it("menjawab ok", async () => {
    const res = await app.request("/api/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("migrasi terpasang", async () => {
    const row = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'stamps'",
    ).first();
    expect(row).not.toBeNull();
  });

  it("alamat tak dikenal → 404 JSON Indonesia", async () => {
    const res = await app.request("/api/tidak-ada", {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ kode: "tidak_ditemukan" });
  });
});
