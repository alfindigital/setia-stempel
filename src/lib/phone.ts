/** Nomor seluler Indonesia → E.164 (+628…). Selain itu null. */
export function normalizePhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-().]/g, "");
  let d = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith("62")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  if (!d.startsWith("8")) return null;
  if (d.length < 9 || d.length > 12) return null;
  return `+62${d}`;
}

export function maskPhone(e164: string): string {
  const local = `0${e164.slice(3)}`;
  return `${local.slice(0, 4)}•••${local.slice(-4)}`;
}
