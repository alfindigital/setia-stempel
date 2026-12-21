import { Html5Qrcode } from "html5-qrcode";
import { useEffect, useRef } from "react";
import { Button, Card } from "../ui";

export function codeFromScan(text: string): string | null {
  const m = text.match(/\/k\/([A-Za-z0-9_-]{16,})/);
  return m ? m[1] : null;
}

export function Scanner(props: { onResult: (text: string) => void; onClose: () => void; onError: (pesan: string) => void }) {
  const cb = useRef(props);
  cb.current = props;
  useEffect(() => {
    const qr = new Html5Qrcode("qr-reader");
    let alive = true;
    const startPromise = qr.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: 240 },
      (text) => {
        if (!alive) return;
        alive = false;
        qr.stop()
          .catch(() => undefined)
          .finally(() => cb.current.onResult(text));
      },
      () => undefined,
    );
    startPromise.catch(() => {
      if (alive) cb.current.onError("Kamera tidak bisa dibuka. Izinkan akses kamera atau cari pakai nomor HP.");
    });
    return () => {
      alive = false;
      startPromise
        .then(() => (qr.isScanning ? qr.stop() : undefined))
        .then(() => qr.clear())
        .catch(() => undefined);
    };
  }, []);
  return (
    <Card>
      <div id="qr-reader" className="overflow-hidden rounded-xl" />
      <Button variant="ghost" onClick={props.onClose}>
        Tutup kamera
      </Button>
    </Card>
  );
}
