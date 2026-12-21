import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const ADMIN = readFileSync(".dev.vars", "utf8").match(/^ADMIN_TOKEN=(.+)$/m)?.[1]?.trim();

async function pressPin(page: Page, pin: string) {
  for (const d of pin) await page.getByRole("button", { name: d, exact: true }).click();
}

test("pemilik → kasir → pelanggan sampai tukar hadiah", async ({ page, browser, request }) => {
  expect(ADMIN, "isi ADMIN_TOKEN di .dev.vars").toBeTruthy();
  const slug = `e2e-${Date.now()}`;
  const res = await request.post("/api/admin/merchants", {
    headers: { authorization: `Bearer ${ADMIN}` },
    data: { nama: "Kopi Uji", slug, jenis_usaha: "kopi", hadiah: "kopi gratis", target_stempel: 3, jeda_menit: 0, pemilik: { nama: "Pemilik", pin: "123456" } },
  });
  expect(res.status()).toBe(201);
  const { login_url } = (await res.json()) as { login_url: string };

  await page.goto(new URL(login_url).pathname);
  await pressPin(page, "123456");
  await expect(page).toHaveURL(/\/dasbor$/);
  await page.getByRole("tab", { name: "Atur" }).click();
  await page.getByLabel("Nama kasir").fill("Dimas");
  await page.getByLabel("PIN kasir (4 angka)").fill("4321");
  await page.getByRole("button", { name: "Tambah kasir" }).click();
  await expect(page.getByText("Kasir ditambahkan")).toBeVisible();
  await page.getByRole("button", { name: "Buat link HP kasir" }).click();
  const link = (await page.getByTestId("link-kasir").textContent())!.trim();

  const kasirCtx = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const kasir = await kasirCtx.newPage();
  let waUrl = "";
  await kasir.route("https://wa.me/**", (route) => {
    waUrl = route.request().url();
    return route.fulfill({ status: 200, contentType: "text/html", body: "<p>wa</p>" });
  });
  await kasir.goto(new URL(link).pathname);
  await kasir.getByRole("button", { name: "Pasang HP ini" }).click();
  await expect(kasir).toHaveURL(/\/kasir$/);
  await pressPin(kasir, "4321");

  await kasir.getByLabel("Nomor HP pelanggan").fill("0812 3456 7890");
  await kasir.getByRole("button", { name: "Cari" }).click();
  await kasir.getByLabel("Nama pelanggan (boleh kosong)").fill("Rina");
  await kasir.getByRole("button", { name: "Daftarkan + stempel pertama" }).click();
  await expect(kasir.getByText("1/3 · 2 lagi")).toBeVisible();

  await kasir.getByRole("button", { name: "Kirim kartu via WA" }).click();
  await expect.poll(() => waUrl).toContain("https://wa.me/6281234567890?text=");
  const text = decodeURIComponent(waUrl.split("text=")[1]);
  expect(text).toContain("Halo Rina!");
  const cardPath = text.match(/\/k\/[A-Za-z0-9_-]+/)![0];

  await kasir.goBack();
  await kasir.getByLabel("Nomor HP pelanggan").fill("081234567890");
  await kasir.getByRole("button", { name: "Cari" }).click();
  await kasir.getByRole("button", { name: "+1 stempel" }).click();
  await expect(kasir.getByText("2/3 · 1 lagi")).toBeVisible();
  await kasir.getByRole("button", { name: "+1 stempel" }).click();
  await expect(kasir.getByText("Hadiah siap: kopi gratis")).toBeVisible();

  const card = await kasirCtx.newPage();
  await card.goto(cardPath);
  await expect(card.getByText("Hadiah siap! Tunjukkan ke kasir untuk ambil kopi gratis")).toBeVisible();
  await expect(card.getByText("0812•••7890", { exact: false })).toBeVisible();
  await card.screenshot({ path: "docs/screenshots/kartu-360.png", fullPage: true });

  await kasir.getByRole("button", { name: "Tukar hadiah" }).click();
  await expect(kasir.getByText("0/3 · 3 lagi")).toBeVisible();
  await kasir.screenshot({ path: "docs/screenshots/kasir-360.png", fullPage: true });

  await page.getByRole("tab", { name: "Ringkasan" }).click();
  await expect(page.getByText("Pelanggan yang balik lagi (30 hari)")).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/dasbor-360.png", fullPage: true });

  const scrollW = await kasir.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollW).toBeLessThanOrEqual(360);
});

test("pendaftaran mandiri lewat standee menunggu persetujuan", async ({ page, request }) => {
  const slug = `e2e-self-${Date.now()}`;
  const res = await request.post("/api/admin/merchants", {
    headers: { authorization: `Bearer ${ADMIN}` },
    data: { nama: "Cukur Uji", slug, jenis_usaha: "cukur", hadiah: "cukur gratis", pemilik: { nama: "P", pin: "123456" } },
  });
  expect(res.status()).toBe(201);
  await page.goto(`/daftar/${slug}`);
  await page.getByLabel("Nama (boleh kosong)").fill("Budi");
  await page.getByLabel("Nomor HP (WhatsApp)").fill("0813 1111 2222");
  await page.getByRole("button", { name: "Daftar" }).click();
  await expect(page.getByText("Tunjukkan layar ini ke kasir untuk mengaktifkan kartu")).toBeVisible();
});
