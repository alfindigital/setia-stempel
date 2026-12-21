import { describe, expect, it } from "vitest";
import {
  buildLists,
  DAY_MS,
  isMenghilang,
  repeatRate30,
  summarize,
  weekly,
  wibDayKey,
  type ListCustomer,
} from "../src/lib/metrics";

const WIB = 7 * 3_600_000;
/** epoch ms pada hari WIB ke-`day`, jam `hour` WIB */
const at = (day: number, hour = 10) => day * DAY_MS - WIB + hour * 3_600_000;
const NOW = at(100, 12);

describe("wibDayKey", () => {
  it("00:30 WIB tanggal 6 = hari tanggal 6", () => {
    expect(wibDayKey(Date.UTC(2026, 10, 5, 17, 30))).toBe(Date.UTC(2026, 10, 6) / DAY_MS);
  });
  it("23:59 WIB tanggal 5 = hari tanggal 5", () => {
    expect(wibDayKey(Date.UTC(2026, 10, 5, 16, 59))).toBe(Date.UTC(2026, 10, 5) / DAY_MS);
  });
  it("helper at() konsisten", () => {
    expect(wibDayKey(at(42, 23))).toBe(42);
    expect(wibDayKey(at(42, 0))).toBe(42);
  });
});

describe("repeatRate30", () => {
  it("menghitung pelanggan dengan ≥2 hari berbeda dalam 30 hari", () => {
    const stamps = [
      { customer_id: "A", created_at: at(95) },
      { customer_id: "A", created_at: at(97) },
      { customer_id: "B", created_at: at(96) },
      { customer_id: "C", created_at: at(98, 9) },
      { customer_id: "C", created_at: at(98, 15) },
      { customer_id: "D", created_at: at(60) },
    ];
    expect(repeatRate30(stamps, NOW)).toEqual({ rate: 1 / 3, repeaters: 1, active: 3 });
  });
  it("tanpa data → 0", () => {
    expect(repeatRate30([], NOW)).toEqual({ rate: 0, repeaters: 0, active: 0 });
  });
});

describe("isMenghilang", () => {
  it("sekali datang: patokan 14 hari", () => {
    expect(isMenghilang([10], 25)).toBe(true);
    expect(isMenghilang([10], 24)).toBe(false);
  });
  it("berkali-kali: > 2 × median jarak", () => {
    expect(isMenghilang([0, 7, 14], 29)).toBe(true);
    expect(isMenghilang([0, 7, 14], 28)).toBe(false);
  });
  it("tanpa kunjungan → false", () => {
    expect(isMenghilang([], 10)).toBe(false);
  });
});

describe("buildLists", () => {
  const cu = (over: Partial<ListCustomer> & { id: string }): ListCustomer => ({
    nama: null,
    phone_e164: "+6281234567890",
    opt_out: 0,
    count: 1,
    target: 10,
    stampTimes: [],
    ...over,
  });

  it("memilah menghilang & hampir penuh dengan pengecualian", () => {
    const res = buildLists(
      [
        cu({ id: "lost", stampTimes: [at(80)] }),
        cu({ id: "fresh", stampTimes: [at(95)] }),
        cu({ id: "optout", opt_out: 1, stampTimes: [at(70)] }),
        cu({ id: "readyLost", count: 10, stampTimes: [at(70)] }),
        cu({ id: "almost", count: 9, stampTimes: [at(99)] }),
      ],
      NOW,
    );
    expect(res.menghilang.map((x) => x.id)).toEqual(["lost"]);
    expect(res.menghilang[0].daysSince).toBe(20);
    expect(res.hampirPenuh.map((x) => x.id)).toEqual(["almost"]);
    expect(res.hampirPenuh[0].sisa).toBe(1);
  });
});

describe("weekly", () => {
  it("membagi baru vs balik per 7 hari terakhir", () => {
    const stamps = [
      { customer_id: "X", created_at: at(99) },
      { customer_id: "Y", created_at: at(90) },
      { customer_id: "Y", created_at: at(99) },
    ];
    const w = weekly(stamps, NOW);
    expect(w).toHaveLength(8);
    expect(w[7]).toEqual({ startDay: 94, baru: 1, balik: 1 });
    expect(w[6]).toEqual({ startDay: 87, baru: 1, balik: 0 });
  });
});

describe("summarize", () => {
  it("menggabungkan angka", () => {
    const s = summarize([{ customer_id: "A", created_at: at(100, 9) }], 5, 2, NOW);
    expect(s.members).toBe(5);
    expect(s.redemptions).toBe(2);
    expect(s.stampsToday).toBe(1);
    expect(s.weekly).toHaveLength(8);
  });
});
