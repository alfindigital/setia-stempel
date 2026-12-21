import { useCallback, useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { api, ApiError, errText, isUnregistered } from "../api";
import { PinPad } from "../components/PinPad";
import { navigate } from "../router";
import type { Jenis, LogItem, Me, Merchant, OwnerListItem, Ringkasan } from "../types";
import { Button, Card, Field, Notice, RetryNotice } from "../ui";

type Msg = { tone: "info" | "error" | "ok"; text: string } | null;
type Guarded = (fn: () => Promise<void>) => Promise<void>;
type Tab = "ringkasan" | "pelanggan" | "atur";

export function Dasbor() {
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [pinFor, setPinFor] = useState<null | (() => Promise<void>)>(null);
  const [pinErr, setPinErr] = useState<string>();
  const [msg, setMsg] = useState<Msg>(null);

  const [loadErr, setLoadErr] = useState<string>();
  const loadMe = useCallback(async () => {
    setLoadErr(undefined);
    try {
      const m = await api<Me>("/api/auth/me");
      if (m.role !== "pemilik") return navigate("/kasir");
      setMe(m);
    } catch (e) {
      if (isUnregistered(e)) location.href = "/";
      else setLoadErr(errText(e));
    }
  }, []);
  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const guarded: Guarded = useCallback(async (fn) => {
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.kode === "perlu_pin") {
        setPinFor(() => fn);
        return;
      }
      setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Terjadi kesalahan" });
    }
  }, []);

  async function unlock(pin: string) {
    try {
      await api("/api/auth/unlock", { pin });
      setPinErr(undefined);
      const f = pinFor;
      setPinFor(null);
      if (f) await guarded(f);
    } catch (e) {
      setPinErr(e instanceof ApiError ? e.message : "Gagal");
    }
  }

  if (!me) {
    if (loadErr) return <RetryNotice message={loadErr} onRetry={() => void loadMe()} />;
    return <main className="p-6 text-center text-stone-600">Memuat…</main>;
  }
  const tabs: { id: Tab; label: string }[] = [
    { id: "ringkasan", label: "Ringkasan" },
    { id: "pelanggan", label: "Pelanggan" },
    { id: "atur", label: "Atur" },
  ];

  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-3 p-4">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Dasbor</p>
          <h1 className="truncate text-lg font-bold">{me.merchant.nama}</h1>
        </div>
        <Button variant="outline" className="min-h-11 w-auto shrink-0 text-sm" onClick={() => navigate("/kasir")}>
          Layar kasir
        </Button>
      </header>
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-stone-200 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 rounded-lg text-sm font-semibold ${tab === t.id ? "bg-white shadow-sm" : "text-stone-700"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {pinFor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Masukkan PIN pemilik"
          className="fixed inset-0 z-50 !mt-0 !mb-0 overflow-y-auto bg-stone-100/95 p-4 pt-10"
        >
          <PinPad length={6} title="PIN pemilik" onSubmit={unlock} error={pinErr} />
          <div className="mx-auto mt-4 max-w-xs">
            <Button
              variant="ghost"
              onClick={() => {
                setPinFor(null);
                setPinErr(undefined);
              }}
            >
              Batal
            </Button>
          </div>
        </div>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {tab === "ringkasan" && <RingkasanTab />}
      {tab === "pelanggan" && <PelangganTab guarded={guarded} />}
      {tab === "atur" && (
        <AturTab
          merchant={me.merchant}
          guarded={guarded}
          onSaved={(text) => {
            setMsg({ tone: "ok", text });
            void loadMe();
          }}
        />
      )}
    </main>
  );
}

const fmtDay = (day: number) =>
  new Date(day * 86_400_000).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

const fmtWib = (t: number) => new Date(t).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-3 text-center">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-stone-600">{label}</p>
    </Card>
  );
}

function RingkasanTab() {
  const [d, setD] = useState<Ringkasan | null>(null);
  const [log, setLog] = useState<LogItem[] | null>(null);
  const [err, setErr] = useState<string>();
  useEffect(() => {
    api<Ringkasan>("/api/owner/ringkasan")
      .then(setD)
      .catch((e: Error) => setErr(e.message));
    api<{ log: LogItem[] }>("/api/owner/log")
      .then((r) => setLog(r.log))
      .catch(() => setLog([]));
  }, []);
  if (err) return <Notice tone="error">{err}</Notice>;
  if (!d) return <p className="text-stone-600">Memuat…</p>;
  const max = Math.max(1, ...d.weekly.map((w) => w.baru + w.balik));
  return (
    <div className="space-y-3">
      <Card>
        <p className="text-sm text-stone-600">Pelanggan yang balik lagi (30 hari)</p>
        <p className="text-5xl font-bold text-teal-800">{Math.round(d.repeat.rate * 100)}%</p>
        <p className="text-sm text-stone-600">
          {d.repeat.repeaters} dari {d.repeat.active} pelanggan aktif datang di 2 hari atau lebih
        </p>
      </Card>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Anggota" value={d.members} />
        <Stat label="Stempel hari ini" value={d.stampsToday} />
        <Stat label="Hadiah ditukar" value={d.redemptions} />
      </div>
      <Card>
        <p className="mb-2 font-semibold">8 minggu terakhir</p>
        <div className="flex h-32 items-end gap-1">
          {d.weekly.map((w) => (
            <div
              key={w.startDay}
              className="flex h-full flex-1 flex-col justify-end"
              title={`${fmtDay(w.startDay)}: ${w.baru} baru, ${w.balik} balik lagi`}
            >
              <div className="bg-amber-400" style={{ height: `${(w.baru / max) * 100}%` }} />
              <div className="bg-teal-700" style={{ height: `${(w.balik / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-stone-600">
          <span>{fmtDay(d.weekly[0].startDay)}</span>
          <span>minggu ini</span>
        </div>
        <div className="mt-2 flex gap-4 text-xs text-stone-700">
          <span>
            <i className="mr-1 inline-block h-2 w-2 bg-teal-700" />
            Balik lagi
          </span>
          <span>
            <i className="mr-1 inline-block h-2 w-2 bg-amber-400" />
            Baru
          </span>
        </div>
      </Card>
      <Card>
        <p className="mb-1 font-semibold">Aktivitas terakhir</p>
        {log === null ? (
          <p className="text-sm text-stone-600">Memuat…</p>
        ) : log.length === 0 ? (
          <p className="text-sm text-stone-600">Belum ada aktivitas.</p>
        ) : (
          <ul className="divide-y divide-stone-200">
            {log.map((l, i) => (
              <li key={i} className="py-2 text-sm">
                <p>
                  <span className="font-semibold">{l.jenis === "tukar" ? "Tukar hadiah" : "Stempel"}</span> · {l.pelanggan}
                </p>
                <p className="text-xs text-stone-600">
                  {l.kasir} · {fmtWib(l.waktu)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PelangganTab({ guarded }: { guarded: Guarded }) {
  const [d, setD] = useState<{ menghilang: OwnerListItem[]; hampirPenuh: OwnerListItem[] } | null>(null);
  const [err, setErr] = useState<string>();
  useEffect(() => {
    api<{ menghilang: OwnerListItem[]; hampirPenuh: OwnerListItem[] }>("/api/owner/daftar")
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, []);
  const kabari = (id: string, jenis: Jenis) =>
    guarded(async () => {
      const r = await api<{ url: string }>("/api/kasir/kabari", { customer_id: id, jenis });
      location.href = r.url;
    });
  if (err) return <Notice tone="error">{err}</Notice>;
  if (!d) return <p className="text-stone-600">Memuat…</p>;
  const row = (it: OwnerListItem, action: ReactNode) => (
    <li key={it.id} className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="truncate font-semibold">{it.nama || "Tanpa nama"}</p>
        <p className="text-xs text-stone-600">
          {it.phone_masked} · {it.count}/{it.target} · {it.daysSince} hari lalu
        </p>
      </div>
      <div className="w-36 shrink-0">{action}</div>
    </li>
  );
  return (
    <div className="space-y-3">
      <Card>
        <p className="font-semibold">Menghilang</p>
        <p className="text-xs text-stone-600">Sudah lewat 2× jarak datang biasanya. Kirim satu per satu.</p>
        {d.menghilang.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Belum ada pelanggan yang menghilang.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-200">
            {d.menghilang.map((it) =>
              row(
                it,
                it.nudgeOk === false ? (
                  <span className="text-xs text-stone-600">Sudah diajak, tunggu 14 hari</span>
                ) : (
                  <Button variant="outline" className="min-h-11 text-sm" onClick={() => kabari(it.id, "ajakan_balik")}>
                    Ajak via WA
                  </Button>
                ),
              ),
            )}
          </ul>
        )}
      </Card>
      <Card>
        <p className="font-semibold">Hampir penuh</p>
        {d.hampirPenuh.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Belum ada yang hampir penuh.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-200">
            {d.hampirPenuh.map((it) =>
              row(
                it,
                <Button variant="outline" className="min-h-11 text-sm" onClick={() => kabari(it.id, "hampir_penuh")}>
                  Kabari via WA
                </Button>,
              ),
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AturTab({ merchant, guarded, onSaved }: { merchant: Merchant; guarded: Guarded; onSaved: (t: string) => void }) {
  return (
    <div className="space-y-3">
      <UsahaForm m={merchant} guarded={guarded} onSaved={onSaved} />
      <KasirList guarded={guarded} onSaved={onSaved} />
      <LinkKasir guarded={guarded} />
      <PerangkatList guarded={guarded} onSaved={onSaved} />
      <TemplateForm guarded={guarded} onSaved={onSaved} />
      <Card>
        <p className="font-semibold">Standee QR pendaftaran</p>
        <p className="text-sm text-stone-600">Cetak ukuran A6, taruh di meja kasir.</p>
        <div className="mt-2">
          <Button variant="outline" onClick={() => navigate("/dasbor/standee")}>
            Buka standee
          </Button>
        </div>
      </Card>
    </div>
  );
}

function UsahaForm({ m, guarded, onSaved }: { m: Merchant; guarded: Guarded; onSaved: (t: string) => void }) {
  const [f, setF] = useState({
    nama: m.nama,
    hadiah: m.hadiah,
    target_stempel: String(m.target_stempel),
    jeda_menit: String(m.jeda_menit),
    warna: m.warna,
    wa_usaha: m.wa_usaha ?? "",
    maps_url: m.maps_url ?? "",
    jenis_usaha: m.jenis_usaha,
  });
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = () =>
    guarded(async () => {
      await api(
        "/api/owner/usaha",
        { ...f, target_stempel: Number(f.target_stempel), jeda_menit: Number(f.jeda_menit) },
        "PATCH",
      );
      onSaved("Pengaturan usaha tersimpan");
    });
  return (
    <Card>
      <p className="mb-2 font-semibold">Usaha</p>
      <div className="space-y-3">
        <Field label="Nama usaha" value={f.nama} onChange={set("nama")} maxLength={60} />
        <Field label="Hadiah" value={f.hadiah} onChange={set("hadiah")} maxLength={60} />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Target stempel" inputMode="numeric" value={f.target_stempel} onChange={set("target_stempel")} />
          <Field label="Jeda (menit)" inputMode="numeric" value={f.jeda_menit} onChange={set("jeda_menit")} />
        </div>
        <label className="block text-sm font-semibold text-stone-800">
          Jenis usaha
          <select value={f.jenis_usaha} onChange={set("jenis_usaha")} className="mt-1 block min-h-12 w-full rounded-xl border border-stone-400 bg-white px-3 text-base">
            <option value="kopi">Kopi / minuman</option>
            <option value="cukur">Cukur / salon</option>
            <option value="laundry">Laundry</option>
            <option value="umum">Lainnya</option>
          </select>
        </label>
        <Field label="Warna kartu" type="color" value={f.warna} onChange={set("warna")} />
        <Field label="Nomor WA usaha" inputMode="tel" value={f.wa_usaha} onChange={set("wa_usaha")} />
        <Field label="Link Google Maps (https)" value={f.maps_url} onChange={set("maps_url")} />
        <Button onClick={save}>Simpan</Button>
      </div>
    </Card>
  );
}

function KasirList({ guarded, onSaved }: { guarded: Guarded; onSaved: (t: string) => void }) {
  const [rows, setRows] = useState<{ id: string; nama: string; role: string; aktif: boolean }[]>([]);
  const [nama, setNama] = useState("");
  const [pin, setPin] = useState("");
  const load = useCallback(async () => setRows((await api<{ kasir: typeof rows }>("/api/owner/kasir")).kasir), []);
  useEffect(() => {
    void load();
  }, [load]);
  const add = () =>
    guarded(async () => {
      await api("/api/owner/kasir", { nama, pin });
      setNama("");
      setPin("");
      await load();
      onSaved("Kasir ditambahkan");
    });
  const off = (id: string, nama: string) =>
    guarded(async () => {
      if (!confirm(`Nonaktifkan kasir ${nama}? Dia tidak bisa masuk lagi dengan PIN-nya.`)) return;
      await api(`/api/owner/kasir/${id}/nonaktif`, {});
      await load();
      onSaved("Kasir dinonaktifkan");
    });
  return (
    <Card>
      <p className="mb-2 font-semibold">Kasir</p>
      <ul className="divide-y divide-stone-200">
        {rows.map((r) => (
          <li key={r.id} className="flex min-h-12 items-center justify-between">
            <span>
              {r.nama} <span className="text-xs text-stone-600">{r.role === "pemilik" ? "(pemilik)" : r.aktif ? "" : "(nonaktif)"}</span>
            </span>
            {r.role === "kasir" && r.aktif && (
              <button type="button" className="min-h-11 px-2 text-sm text-red-700 underline" onClick={() => off(r.id, r.nama)}>
                Nonaktifkan
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2">
        <Field label="Nama kasir" value={nama} onChange={(e) => setNama(e.target.value)} maxLength={40} />
        <Field label="PIN kasir (4 angka)" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        <Button onClick={add} disabled={!nama.trim() || pin.length !== 4}>
          Tambah kasir
        </Button>
      </div>
    </Card>
  );
}

function LinkKasir({ guarded }: { guarded: Guarded }) {
  const [url, setUrl] = useState<string | null>(null);
  const make = () =>
    guarded(async () => {
      setUrl((await api<{ url: string }>("/api/owner/link-kasir", {})).url);
    });
  return (
    <Card>
      <p className="font-semibold">Pasang HP kasir</p>
      <p className="text-sm text-stone-600">Link sekali pakai, berlaku 24 jam. Buka di HP kasir.</p>
      <div className="mt-2 space-y-2">
        <Button variant="outline" onClick={make}>
          Buat link HP kasir
        </Button>
        {url && (
          <>
            <p data-testid="link-kasir" className="break-all rounded-xl bg-stone-100 p-3 text-sm">
              {url}
            </p>
            <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(url)}>
              Salin link
            </Button>
            <a
              className="block min-h-12 rounded-xl bg-teal-700 px-4 py-3 text-center font-semibold text-white"
              href={`https://wa.me/?text=${encodeURIComponent(`Link pasang HP kasir SETIA (sekali pakai, 24 jam): ${url}`)}`}
            >
              Kirim link via WA
            </a>
          </>
        )}
      </div>
    </Card>
  );
}

function PerangkatList({ guarded, onSaved }: { guarded: Guarded; onSaved: (t: string) => void }) {
  const [rows, setRows] = useState<
    { id: string; role: string; label: string; created_at: number; revoked_at: number | null; ini?: boolean }[]
  >([]);
  const load = useCallback(async () => setRows((await api<{ perangkat: typeof rows }>("/api/owner/perangkat")).perangkat), []);
  useEffect(() => {
    void load();
  }, [load]);
  const cabut = (id: string, label: string) =>
    guarded(async () => {
      if (!confirm(`Cabut akses "${label}"? HP itu tidak bisa dipakai lagi sampai dipasang ulang.`)) return;
      await api(`/api/owner/perangkat/${id}/cabut`, {});
      await load();
      onSaved("Perangkat dicabut");
    });
  return (
    <Card>
      <p className="mb-2 font-semibold">Perangkat terdaftar</p>
      <ul className="divide-y divide-stone-200">
        {rows.map((r) => (
          <li key={r.id} className="flex min-h-12 items-center justify-between">
            <span className={r.revoked_at ? "text-stone-400 line-through" : ""}>
              {r.label} <span className="text-xs text-stone-600">({r.role})</span>
              {r.ini && <span className="ml-1 text-xs font-semibold text-teal-800">(HP ini)</span>}
            </span>
            {!r.revoked_at && !r.ini && (
              <button type="button" className="min-h-11 px-2 text-sm text-red-700 underline" onClick={() => cabut(r.id, r.label)}>
                Cabut
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const JENIS_LABEL: Record<Jenis, string> = {
  kartu_baru: "Kartu baru",
  hampir_penuh: "Hampir penuh",
  ajakan_balik: "Ajakan balik",
  hadiah_siap: "Hadiah siap",
};

function TemplateForm({ guarded, onSaved }: { guarded: Guarded; onSaved: (t: string) => void }) {
  const [rows, setRows] = useState<{ jenis: Jenis; teks: string; bawaan: boolean }[]>([]);
  const load = useCallback(async () => setRows((await api<{ template: typeof rows }>("/api/owner/template")).template), []);
  useEffect(() => {
    void load();
  }, [load]);
  const save = (jenis: Jenis, teks: string) =>
    guarded(async () => {
      await api("/api/owner/template", { jenis, teks }, "PUT");
      await load();
      onSaved(teks ? "Template tersimpan" : "Template kembali ke bawaan");
    });
  return (
    <Card>
      <p className="font-semibold">Pesan WA</p>
      <p className="text-xs text-stone-600">Kata kunci: {"{nama} {usaha} {link} {n} {target} {sisa} {hadiah}"}</p>
      <div className="mt-2 space-y-4">
        {rows.map((r) => (
          <TemplateRow key={r.jenis} row={r} onSave={save} />
        ))}
      </div>
    </Card>
  );
}

function TemplateRow({ row, onSave }: { row: { jenis: Jenis; teks: string; bawaan: boolean }; onSave: (j: Jenis, t: string) => void }) {
  const [teks, setTeks] = useState(row.teks);
  useEffect(() => setTeks(row.teks), [row.teks]);
  return (
    <div>
      <label className="block text-sm font-semibold text-stone-800">
        {JENIS_LABEL[row.jenis]} {row.bawaan && <span className="font-normal text-stone-500">(bawaan)</span>}
        <textarea
          value={teks}
          maxLength={1000}
          rows={3}
          onChange={(e) => setTeks(e.target.value)}
          className="mt-1 block w-full rounded-xl border border-stone-400 p-3 text-base font-normal"
        />
      </label>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <Button variant="outline" className="min-h-11 text-sm" onClick={() => onSave(row.jenis, teks)}>
          Simpan
        </Button>
        <Button variant="ghost" className="min-h-11 text-sm" onClick={() => onSave(row.jenis, "")}>
          Pakai bawaan
        </Button>
      </div>
    </div>
  );
}
