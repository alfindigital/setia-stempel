import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { navigate } from "../router";
import type { Me } from "../types";
import { Button, Card, Field, Notice } from "../ui";

export function Pasang({ token }: { token: string }) {
  const [label, setLabel] = useState("HP kasir");
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [isOwnerPhone, setIsOwnerPhone] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    api<Me>("/api/auth/me")
      .then((m) => setIsOwnerPhone(m.role === "pemilik"))
      .catch(() => setIsOwnerPhone(false));
  }, []);
  async function submit() {
    setBusy(true);
    setErr(undefined);
    try {
      await api("/api/auth/kasir", { token, label });
      navigate("/kasir");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Gagal memasang");
    } finally {
      setBusy(false);
    }
  }
  const needConfirm = isOwnerPhone && !confirmed;
  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-3 p-4 pt-12">
      <p className="text-center text-sm font-semibold tracking-wide text-teal-800">SETIA</p>
      <Card>
        <h1 className="text-lg font-bold">Pasang HP ini sebagai HP kasir</h1>
        <p className="mt-1 text-sm text-stone-600">Link ini cuma bisa dipakai sekali.</p>
        <p className="mt-1 text-sm text-stone-600">Buka link ini di Chrome atau Safari, bukan di dalam WhatsApp.</p>
        {isOwnerPhone && (
          <div className="mt-3">
            <Notice tone="error">
              HP ini sudah terdaftar sebagai HP pemilik. Kalau dipasang jadi HP kasir, akses pemilik di HP ini hilang.
            </Notice>
          </div>
        )}
        <div className="mt-4">
          <Field label="Nama HP ini" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </div>
        {err && (
          <div className="mt-3">
            <Notice tone="error">{err}</Notice>
          </div>
        )}
        <div className="mt-4 space-y-2">
          {needConfirm ? (
            <Button variant="danger" onClick={() => setConfirmed(true)}>
              Tetap pasang sebagai HP kasir
            </Button>
          ) : (
            <Button onClick={submit} disabled={busy}>
              Pasang HP ini
            </Button>
          )}
          {needConfirm && (
            <Button variant="ghost" onClick={() => navigate("/dasbor")}>
              Batal, kembali ke dasbor
            </Button>
          )}
        </div>
      </Card>
    </main>
  );
}
