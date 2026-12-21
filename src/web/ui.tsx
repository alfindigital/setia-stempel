import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "outline" | "ghost" | "danger";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base = "min-h-12 w-full rounded-xl px-4 text-base font-semibold transition active:scale-[.98] disabled:opacity-50";
  const v: Record<Variant, string> = {
    primary: "bg-teal-700 text-white",
    outline: "border-2 border-teal-700 bg-white text-teal-800",
    ghost: "text-stone-700 underline",
    danger: "bg-red-700 text-white",
  };
  return <button type="button" className={`${base} ${v[variant]} ${className}`} {...p} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  const t = { info: "bg-stone-200 text-stone-800", error: "bg-red-50 text-red-800", ok: "bg-teal-50 text-teal-900" }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${t}`}>
      {children}
    </p>
  );
}

export function RetryNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main className="mx-auto max-w-md space-y-3 p-4 pt-12">
      <Notice tone="error">{message}</Notice>
      <Button onClick={onRetry}>Coba lagi</Button>
    </main>
  );
}

export function Field({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm font-semibold text-stone-800">
      {label}
      <input className="mt-1 block min-h-12 w-full rounded-xl border border-stone-400 bg-white px-3 text-base font-normal" {...p} />
    </label>
  );
}
