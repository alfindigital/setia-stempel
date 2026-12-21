import { useState } from "react";
import { api, ApiError } from "../api";
import { PinPad } from "../components/PinPad";
import { navigate } from "../router";

export function Masuk({ token }: { token: string }) {
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(pin: string) {
    setBusy(true);
    setErr(undefined);
    try {
      await api("/api/auth/pemilik", { token, pin, label: "HP pemilik" });
      navigate("/dasbor");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Gagal masuk");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-dvh p-4 pt-12">
      <p className="mb-6 text-center text-sm font-semibold tracking-wide text-teal-800">SETIA</p>
      <PinPad length={6} title="Masukkan PIN pemilik" onSubmit={submit} error={err} busy={busy} />
    </main>
  );
}
