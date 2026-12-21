import { useCallback, useEffect, useState } from "react";
import { api, errText, isUnregistered } from "../api";
import { navigate } from "../router";
import type { Me } from "../types";
import { Card, RetryNotice } from "../ui";

export function Home() {
  const [unregistered, setUnregistered] = useState(false);
  const [err, setErr] = useState<string>();
  const load = useCallback(() => {
    setErr(undefined);
    api<Me>("/api/auth/me")
      .then((me) => navigate(me.role === "pemilik" ? "/dasbor" : "/kasir"))
      .catch((e) => (isUnregistered(e) ? setUnregistered(true) : setErr(errText(e))));
  }, []);
  useEffect(load, [load]);
  if (err) return <RetryNotice message={err} onRetry={load} />;
  if (!unregistered) return <main className="p-6 text-center text-stone-600">Memuat…</main>;
  return (
    <main className="mx-auto max-w-md p-4 pt-12">
      <Card>
        <h1 className="text-lg font-bold">SETIA</h1>
        <p className="mt-2 text-stone-700">Perangkat ini belum terdaftar. Minta link pasang dari pemilik usaha.</p>
      </Card>
    </main>
  );
}
