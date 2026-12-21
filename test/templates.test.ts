import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, renderTemplate, waUrl } from "../src/lib/templates";

const vars = { nama: "Rina", usaha: "Kopi Senja", link: "https://x/k/abc", n: 1, target: 10, sisa: 9, hadiah: "kopi gratis" };

describe("renderTemplate", () => {
  it("mengisi template kartu baru", () => {
    expect(renderTemplate(DEFAULT_TEMPLATES.kartu_baru, vars)).toBe(
      "Halo Rina! Makasih udah mampir ke Kopi Senja 🙏 Ini kartu stempel kamu: https://x/k/abc (1/10). Kumpulin 10, dapat kopi gratis.",
    );
  });
  it("nama kosong → kak", () => {
    expect(renderTemplate("Halo {nama}!", { ...vars, nama: null })).toBe("Halo kak!");
    expect(renderTemplate("Halo {nama}!", { ...vars, nama: "   " })).toBe("Halo kak!");
  });
  it("placeholder tak dikenal dibiarkan", () => {
    expect(renderTemplate("{foo} {usaha}", vars)).toBe("{foo} Kopi Senja");
  });
});

describe("waUrl", () => {
  it("meng-encode simbol, emoji, dan baris baru", () => {
    expect(waUrl("+6281234567890", "A & B 🙏\n<x>")).toBe(
      "https://wa.me/6281234567890?text=A%20%26%20B%20%F0%9F%99%8F%0A%3Cx%3E",
    );
  });
});
