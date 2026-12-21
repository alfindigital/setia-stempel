import { useState } from "react";
import { Notice } from "../ui";

export function PinPad(props: { length: 4 | 6; title: string; onSubmit: (pin: string) => void; error?: string; busy?: boolean }) {
  const [pin, setPin] = useState("");
  const press = (d: string) => {
    if (props.busy) return;
    const next = (pin + d).slice(0, props.length);
    if (next.length === props.length) {
      setPin("");
      props.onSubmit(next);
    } else {
      setPin(next);
    }
  };
  const key = "min-h-16 rounded-2xl bg-white text-2xl font-semibold shadow-sm active:bg-stone-200 disabled:opacity-50";
  return (
    <div className="mx-auto max-w-xs">
      <h2 className="text-center text-lg font-bold">{props.title}</h2>
      <div className="my-4 flex justify-center gap-3" aria-label={`${pin.length} dari ${props.length} angka`}>
        {Array.from({ length: props.length }, (_, i) => (
          <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? "bg-teal-700" : "border-2 border-stone-400"}`} />
        ))}
      </div>
      {props.error && <Notice tone="error">{props.error}</Notice>}
      <div className="mt-3 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" className={key} disabled={props.busy} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button type="button" className={key} disabled={props.busy} onClick={() => press("0")}>
          0
        </button>
        <button type="button" className="min-h-16 rounded-2xl text-base text-stone-700" onClick={() => setPin(pin.slice(0, -1))}>
          Hapus
        </button>
      </div>
    </div>
  );
}
