import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errText, isUnregistered } from "../api";
import { PinPad } from "../components/PinPad";
import { codeFromScan, Scanner } from "../components/Scanner";
import { StampDots } from "../components/StampDots";
import type { CustomerView, Jenis, Me } from "../types";
import { Button, Card, Field, Notice, RetryNotice } from "../ui";

type Msg = { tone: "info" | "error" | "ok"; text: string } | null;

export function Kasir() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadErr, setLoadErr] = useState<string>();
  const [needPin, setNeedPin] = useState(false);
  const [pinErr, setPinErr] = useState<string>();
  const [customer, setCustomer] = useState<CustomerView | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [notFoundHp, setNotFoundHp] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<CustomerView[]>([]);
  const idem = useRef<Record<string, string>>({});
  const keyFor = (action: string) => (idem.current[action] ??= crypto.randomUUID());
  const clearKey = (action: string) => {
    delete idem.current[action];
  };
  const resetKeys = () => {
    idem.current = {};
  };

  const loadMe = useCallback(async () => {
    setLoadErr(undefined);
    try {
      const m = await api<Me>("/api/auth/me");
      setMe(m);
      setNeedPin(!m.unlocked);
    } catch (e) {
      if (isUnregistered(e)) location.href = "/";
      else setLoadErr(errText(e));
    }
  }, []);
  const loadPending = useCallback(async () => {
    try {
      setPending((await api<{ customers: CustomerView[] }>("/api/kasir/menunggu")).customers);
    } catch {
      setPending([]);
    }
  }, []);
  useEffect(() => {
    void loadMe();
    void loadPending();
  }, [loadMe, loadPending]);

  function handleErr(e: unknown, key?: string) {
    if (e instanceof ApiError) {
      if (e.kode === "idem_dipakai" && key) clearKey(key);
      if (e.kode === "perlu_pin") return setNeedPin(true);
      if (e.kode === "belum_masuk") {
        location.href = "/";
        return;
      }
      return setMsg({ tone: "error", text: e.message });
    }
    setMsg({ tone: "error", text: "Terjadi kesalahan. Coba lagi." });
  }

  async function run<T>(fn: () => Promise<T>, key?: string): Promise<T | undefined> {
    setBusy(true);
    setMsg(null);
    try {
      return await fn();
    } catch (e) {
      handleErr(e, key);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function unlock(pin: string) {
    setPinErr(undefined);
    try {
      await api("/api/auth/unlock", { pin });
      setNeedPin(false);
      await loadMe();
    } catch (e) {
      setPinErr(e instanceof ApiError ? e.message : "Gagal");
    }
  }

  async function findByHp(hp: string) {
    const r = await run(() => api<{ customer: CustomerView | null }>(`/api/kasir/cari?hp=${encodeURIComponent(hp)}`));
    if (!r) return;
    resetKeys();
    setIsNew(false);
    setCustomer(r.customer);
    setNotFoundHp(r.customer ? null : hp);
  }

  async function onScan(text: string) {
    setScan(false);
    const code = codeFromScan(text);
    if (!code) return setMsg({ tone: "error", text: "QR ini bukan kartu SETIA." });
    const r = await run(() => api<{ customer: CustomerView }>(`/api/kasir/kartu/${code}`));
    if (r) {
      resetKeys();
      setCustomer(r.customer);
      setIsNew(false);
      setNotFoundHp(null);
    }
  }

  async function register(nama: string) {
    if (!notFoundHp) return;
    const dk = `daftar:${notFoundHp}`;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ customer: CustomerView }>("/api/kasir/daftar", { hp: notFoundHp, nama, idem_key: keyFor(dk) });
      resetKeys();
      setCustomer(r.customer);
      setIsNew(true);
      setNotFoundHp(null);
      navigator.vibrate?.(60);
      setMsg({ tone: "ok", text: "Terdaftar, stempel pertama masuk." });
    } catch (e) {
      if (e instanceof ApiError && e.kode === "sudah_terdaftar") {
        resetKeys();
        setCustomer(e.data.customer as CustomerView);
        setNotFoundHp(null);
      } else {
        handleErr(e, dk);
      }
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "stempel" | "tukar" | "setujui") {
    if (!customer) return;
    const k = `${action}:${customer.id}`;
    setBusy(true);
    setMsg(null);
    let r: { customer: CustomerView; duplikat?: boolean };
    try {
      r = await api<{ customer: CustomerView; duplikat?: boolean }>(`/api/kasir/${action}`, {
        customer_id: customer.id,
        idem_key: keyFor(k),
      });
    } catch (e) {
      if (action === "tukar" && e instanceof ApiError && e.kode === "belum_penuh") {
        // kemungkinan ketukan ulang: hadiah sudah ditukar, ambil keadaan terbaru
        clearKey(k);
        try {
          setCustomer((await api<{ customer: CustomerView }>(`/api/kasir/kartu/${customer.card_code}`)).customer);
          setMsg({ tone: "info", text: "Hadiah sudah ditukar sebelumnya." });
        } catch (e2) {
          handleErr(e2);
        }
      } else {
        handleErr(e, k);
      }
      return;
    } finally {
      setBusy(false);
    }
    clearKey(k);
    setCustomer(r.customer);
    if (r.duplikat && action === "stempel") {
      setMsg({ tone: "info", text: "Stempel ini sudah tercatat sebelumnya, tidak ditambah lagi." });
    } else {
      navigator.vibrate?.(60);
      setMsg({
        tone: "ok",
        text: action === "tukar" ? "Hadiah ditukar. Kartu mulai dari nol." : `Stempel masuk: ${r.customer.count}/${r.customer.target}`,
      });
    }
    if (action === "setujui") {
      setIsNew(true);
      void loadPending();
    }
  }

  async function kabari(jenis: Jenis) {
    if (!customer) return;
    const r = await run(() => api<{ url: string }>("/api/kasir/kabari", { customer_id: customer.id, jenis }));
    if (r) location.href = r.url;
  }

  if (!me) {
    if (loadErr) return <RetryNotice message={loadErr} onRetry={() => void loadMe()} />;
    return <main className="p-6 text-center text-stone-600">Memuat…</main>;
  }

  if (needPin) {
    const isOwner = me.role === "pemilik";
    return (
      <main className="min-h-dvh p-4 pt-10">
        <p className="mb-4 text-center text-sm font-semibold text-teal-800">{me.merchant.nama}</p>
        <PinPad length={isOwner ? 6 : 4} title={isOwner ? "PIN pemilik" : "PIN kasir"} onSubmit={unlock} error={pinErr} />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-3 p-4">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Kasir</p>
          <h1 className="text-lg font-bold">{me.merchant.nama}</h1>
        </div>
        <span className="text-sm text-stone-600">{me.staff?.nama}</span>
      </header>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {scan ? (
        <Scanner onResult={onScan} onClose={() => setScan(false)} onError={(t) => { setScan(false); setMsg({ tone: "error", text: t }); }} />
      ) : (
        <Button onClick={() => setScan(true)} disabled={busy}>
          Pindai kartu pelanggan
        </Button>
      )}
      <PhoneSearch onSearch={findByHp} busy={busy} />
      {notFoundHp && <RegisterForm hp={notFoundHp} busy={busy} onRegister={register} onCancel={() => setNotFoundHp(null)} />}
      {customer && (
        <CustomerPanel
          c={customer}
          hadiah={me.merchant.hadiah}
          isNew={isNew}
          busy={busy}
          onAct={act}
          onKabari={kabari}
          onClose={() => {
            resetKeys();
            setCustomer(null);
            setIsNew(false);
          }}
        />
      )}
      {pending.length > 0 && (
        <Card>
          <p className="mb-2 font-semibold">Menunggu persetujuan</p>
          <ul className="divide-y divide-stone-200">
            {pending.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between text-left"
                  onClick={() => {
                    resetKeys();
                    setCustomer(p);
                    setIsNew(false);
                  }}
                >
                  <span>{p.nama || "Tanpa nama"}</span>
                  <span className="text-sm text-stone-600">{p.phone_masked}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}

function PhoneSearch({ onSearch, busy }: { onSearch: (hp: string) => void; busy: boolean }) {
  const [hp, setHp] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (hp.trim()) onSearch(hp.trim());
      }}
    >
      <input
        aria-label="Nomor HP pelanggan"
        inputMode="tel"
        autoComplete="off"
        placeholder="Nomor HP, mis. 0812…"
        value={hp}
        onChange={(e) => setHp(e.target.value)}
        className="min-h-12 min-w-0 flex-1 rounded-xl border border-stone-400 bg-white px-3 text-base"
      />
      <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-stone-800 px-5 font-semibold text-white disabled:opacity-50">
        Cari
      </button>
    </form>
  );
}

function RegisterForm(props: { hp: string; busy: boolean; onRegister: (nama: string) => void; onCancel: () => void }) {
  const [nama, setNama] = useState("");
  return (
    <Card>
      <p className="font-semibold">Nomor {props.hp} belum terdaftar.</p>
      <div className="mt-3">
        <Field label="Nama pelanggan (boleh kosong)" value={nama} maxLength={60} onChange={(e) => setNama(e.target.value)} />
      </div>
      <div className="mt-3 space-y-2">
        <Button onClick={() => props.onRegister(nama.trim())} disabled={props.busy}>
          Daftarkan + stempel pertama
        </Button>
        <Button variant="ghost" onClick={props.onCancel}>
          Batal
        </Button>
      </div>
    </Card>
  );
}

function CustomerPanel(props: {
  c: CustomerView;
  hadiah: string;
  isNew: boolean;
  busy: boolean;
  onAct: (a: "stempel" | "tukar" | "setujui") => void;
  onKabari: (j: Jenis) => void;
  onClose: () => void;
}) {
  const { c, busy } = props;
  const status =
    c.status === "menunggu" ? "Belum disetujui" : c.rewardReady ? `Hadiah siap: ${props.hadiah}` : `${c.count}/${c.target} · ${c.sisa} lagi`;
  return (
    <Card>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-lg font-bold">{c.nama || "Pelanggan"}</p>
          <p className="text-sm text-stone-600">{c.phone_masked}</p>
        </div>
        <button type="button" onClick={props.onClose} className="min-h-11 px-2 text-sm text-stone-600 underline">
          Tutup
        </button>
      </div>
      <StampDots count={c.count} target={c.target} />
      <p className="text-center font-semibold">{status}</p>
      <div className="mt-3 space-y-2">
        {c.status === "menunggu" ? (
          <Button onClick={() => props.onAct("setujui")} disabled={busy}>
            Setujui + stempel pertama
          </Button>
        ) : c.rewardReady ? (
          <>
            <Button onClick={() => props.onAct("tukar")} disabled={busy}>
              Tukar hadiah
            </Button>
            <Button variant="outline" onClick={() => props.onKabari("hadiah_siap")} disabled={busy}>
              Kabari via WA: hadiah siap
            </Button>
          </>
        ) : (
          <Button onClick={() => props.onAct("stempel")} disabled={busy} className="min-h-16 text-xl">
            +1 stempel
          </Button>
        )}
        {props.isNew && c.status === "aktif" && (
          <Button variant="outline" onClick={() => props.onKabari("kartu_baru")} disabled={busy}>
            Kirim kartu via WA
          </Button>
        )}
        {!props.isNew && c.status === "aktif" && (
          <Button variant="outline" onClick={() => props.onKabari("kartu_baru")} disabled={busy}>
            Kirim ulang kartu via WA
          </Button>
        )}
        {!props.isNew && c.status === "aktif" && !c.rewardReady && c.sisa <= 2 && !c.opt_out && (
          <Button variant="outline" onClick={() => props.onKabari("hampir_penuh")} disabled={busy}>
            Kabari via WA: tinggal {c.sisa} lagi
          </Button>
        )}
      </div>
    </Card>
  );
}
