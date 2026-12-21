import { describe, expect, it } from "vitest";
import {
  canNudge,
  cardState,
  checkStamp,
  LOCK_MS,
  MAX_PIN_FAIL,
  NUDGE_GAP_MS,
  PIN_REMEMBER_MS,
} from "../src/lib/rules";

describe("konstanta", () => {
  it("nilai batas PIN dan ajakan dikunci", () => {
    expect(PIN_REMEMBER_MS).toBe(10 * 60_000);
    expect(MAX_PIN_FAIL).toBe(5);
    expect(LOCK_MS).toBe(15 * 60_000);
    expect(NUDGE_GAP_MS).toBe(14 * 86_400_000);
  });
});

const base = { now: 1_000_000_000, lastStampAt: null, jedaMenit: 60, count: 3, target: 10, status: "aktif" as const };

describe("cardState", () => {
  it("menghitung sisa", () => {
    expect(cardState(3, 10)).toEqual({ count: 3, target: 10, rewardReady: false, sisa: 7 });
  });
  it("penuh dan dipotong ke target", () => {
    expect(cardState(12, 10)).toEqual({ count: 10, target: 10, rewardReady: true, sisa: 0 });
  });
});

describe("checkStamp", () => {
  it("boleh bila belum pernah", () => {
    expect(checkStamp(base)).toEqual({ ok: true });
  });
  it("tolak saat menunggu persetujuan", () => {
    expect(checkStamp({ ...base, status: "menunggu" })).toEqual({ ok: false, reason: "menunggu" });
  });
  it("tolak saat hadiah siap", () => {
    expect(checkStamp({ ...base, count: 10 })).toEqual({ ok: false, reason: "hadiah_siap" });
  });
  it("tolak di dalam jeda dan beri sisa waktu", () => {
    const r = checkStamp({ ...base, lastStampAt: base.now - 10 * 60_000 });
    expect(r).toEqual({ ok: false, reason: "jeda", retryAfterMs: 50 * 60_000 });
  });
  it("boleh setelah jeda lewat", () => {
    expect(checkStamp({ ...base, lastStampAt: base.now - 60 * 60_000 })).toEqual({ ok: true });
  });
  it("jeda 0 berarti bebas", () => {
    expect(checkStamp({ ...base, jedaMenit: 0, lastStampAt: base.now - 1 })).toEqual({ ok: true });
  });
});

describe("canNudge", () => {
  it("selain ajakan_balik selalu boleh", () => {
    expect(canNudge("kartu_baru", base.now - 1, base.now)).toBe(true);
  });
  it("ajakan_balik maksimal sekali per 14 hari", () => {
    expect(canNudge("ajakan_balik", null, base.now)).toBe(true);
    expect(canNudge("ajakan_balik", base.now - NUDGE_GAP_MS + 1, base.now)).toBe(false);
    expect(canNudge("ajakan_balik", base.now - NUDGE_GAP_MS, base.now)).toBe(true);
  });
});
