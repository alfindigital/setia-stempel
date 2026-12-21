import qrcode from "qrcode-generator";
import { useCallback, useEffect, useState } from "react";
import { api, errText, isUnregistered } from "../api";
import type { Me } from "../types";
import { Button, RetryNotice } from "../ui";

function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}

export function Standee() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string>();
  const load = useCallback(() => {
    setErr(undefined);
    api<Me>("/api/auth/me")
      .then(setMe)
      .catch((e) => (isUnregistered(e) ? (location.href = "/") : setErr(errText(e))));
  }, []);
  useEffect(load, [load]);
  if (err) return <RetryNotice message={err} onRetry={load} />;
  if (!me) return <main className="p-6 text-center text-stone-600">Memuat…</main>;
  const m = me.merchant;
  const url = `${location.origin}/daftar/${m.slug}`;
  return (
    <main className="mx-auto max-w-sm p-4">
      <div className="no-print mb-3 space-y-2">
        <Button onClick={() => print()}>Cetak (A6)</Button>
        <Button variant="ghost" onClick={() => history.back()}>
          Kembali
        </Button>
      </div>
      <section className="rounded-2xl bg-white p-5 text-center" style={{ borderTop: `12px solid ${m.warna}` }}>
        <h1 className="text-2xl font-bold">{m.nama}</h1>
        <p className="mt-1 text-lg">
          Kumpulkan {m.target_stempel} stempel, dapat <b>{m.hadiah}</b>
        </p>
        <div className="mx-auto my-4 w-56" dangerouslySetInnerHTML={{ __html: qrSvg(url) }} />
        <p className="font-semibold">Pindai pakai kamera HP</p>
        <p className="text-sm text-stone-600">Tanpa download aplikasi. Lalu tunjukkan kartumu ke kasir.</p>
      </section>
    </main>
  );
}
