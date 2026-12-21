import { cardState } from "./rules";

export const DAY_MS = 86_400_000;
const WIB_OFFSET = 7 * 3_600_000;

export type StampRow = { customer_id: string; created_at: number };

export function wibDayKey(ts: number): number {
  return Math.floor((ts + WIB_OFFSET) / DAY_MS);
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function visitDays(times: number[]): number[] {
  return [...new Set(times.map(wibDayKey))].sort((a, b) => a - b);
}

export function repeatRate30(stamps: StampRow[], now: number) {
  const from = now - 30 * DAY_MS;
  const days = new Map<string, Set<number>>();
  for (const s of stamps) {
    if (s.created_at < from || s.created_at > now) continue;
    let set = days.get(s.customer_id);
    if (!set) {
      set = new Set();
      days.set(s.customer_id, set);
    }
    set.add(wibDayKey(s.created_at));
  }
  const active = days.size;
  let repeaters = 0;
  for (const set of days.values()) if (set.size >= 2) repeaters++;
  return { rate: active ? repeaters / active : 0, repeaters, active };
}

export function isMenghilang(days: number[], todayKey: number): boolean {
  if (days.length === 0) return false;
  const since = todayKey - days[days.length - 1];
  if (days.length === 1) return since > 14;
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  return since > 2 * median(gaps);
}

export type ListCustomer = {
  id: string;
  nama: string | null;
  phone_e164: string;
  opt_out: number;
  count: number;
  target: number;
  stampTimes: number[];
};

export type ListItem = {
  id: string;
  nama: string | null;
  phone_e164: string;
  count: number;
  target: number;
  sisa: number;
  daysSince: number;
};

export function buildLists(customers: ListCustomer[], now: number) {
  const today = wibDayKey(now);
  const menghilang: ListItem[] = [];
  const hampirPenuh: ListItem[] = [];
  for (const cu of customers) {
    if (cu.opt_out) continue;
    const days = visitDays(cu.stampTimes);
    if (days.length === 0) continue;
    const st = cardState(cu.count, cu.target);
    if (st.rewardReady) continue;
    const item: ListItem = {
      id: cu.id,
      nama: cu.nama,
      phone_e164: cu.phone_e164,
      count: st.count,
      target: st.target,
      sisa: st.sisa,
      daysSince: today - days[days.length - 1],
    };
    if (isMenghilang(days, today)) menghilang.push(item);
    if (st.sisa <= 2) hampirPenuh.push(item);
  }
  menghilang.sort((a, b) => b.daysSince - a.daysSince);
  hampirPenuh.sort((a, b) => a.sisa - b.sisa);
  return { menghilang, hampirPenuh };
}

export type WeekBucket = { startDay: number; baru: number; balik: number };

export function weekly(stamps: StampRow[], now: number, weeks = 8): WeekBucket[] {
  const today = wibDayKey(now);
  const first = new Map<string, number>();
  for (const s of stamps) {
    const d = wibDayKey(s.created_at);
    const f = first.get(s.customer_id);
    if (f === undefined || d < f) first.set(s.customer_id, d);
  }
  const out: WeekBucket[] = [];
  for (let i = 0; i < weeks; i++) {
    const startDay = today - 7 * (weeks - i) + 1;
    const endDay = startDay + 6;
    const seen = new Set<string>();
    let baru = 0;
    let balik = 0;
    for (const s of stamps) {
      const d = wibDayKey(s.created_at);
      if (d < startDay || d > endDay || seen.has(s.customer_id)) continue;
      seen.add(s.customer_id);
      if ((first.get(s.customer_id) as number) >= startDay) baru++;
      else balik++;
    }
    out.push({ startDay, baru, balik });
  }
  return out;
}

export type Summary = {
  repeat: { rate: number; repeaters: number; active: number };
  members: number;
  stampsToday: number;
  redemptions: number;
  weekly: WeekBucket[];
};

export function summarize(stamps: StampRow[], members: number, redemptions: number, now: number): Summary {
  const today = wibDayKey(now);
  return {
    repeat: repeatRate30(stamps, now),
    members,
    stampsToday: stamps.filter((s) => wibDayKey(s.created_at) === today).length,
    redemptions,
    weekly: weekly(stamps, now),
  };
}
