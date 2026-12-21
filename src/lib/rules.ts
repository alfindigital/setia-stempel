export const PIN_REMEMBER_MS = 10 * 60_000;
export const MAX_PIN_FAIL = 5;
export const LOCK_MS = 15 * 60_000;
export const NUDGE_GAP_MS = 14 * 86_400_000;

export type CardState = { count: number; target: number; rewardReady: boolean; sisa: number };

export function cardState(count: number, target: number): CardState {
  const c = Math.min(count, target);
  return { count: c, target, rewardReady: c >= target, sisa: Math.max(target - c, 0) };
}

export type StampCheck =
  | { ok: true }
  | { ok: false; reason: "jeda" | "hadiah_siap" | "menunggu"; retryAfterMs?: number };

export function checkStamp(a: {
  now: number;
  lastStampAt: number | null;
  jedaMenit: number;
  count: number;
  target: number;
  status: "aktif" | "menunggu";
}): StampCheck {
  if (a.status === "menunggu") return { ok: false, reason: "menunggu" };
  if (a.count >= a.target) return { ok: false, reason: "hadiah_siap" };
  if (a.lastStampAt !== null && a.jedaMenit > 0) {
    const need = a.jedaMenit * 60_000;
    const diff = a.now - a.lastStampAt;
    if (diff < need) return { ok: false, reason: "jeda", retryAfterMs: need - diff };
  }
  return { ok: true };
}

export function canNudge(jenis: string, lastSameAt: number | null, now: number): boolean {
  if (jenis !== "ajakan_balik") return true;
  return lastSameAt === null || now - lastSameAt >= NUDGE_GAP_MS;
}
