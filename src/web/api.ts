export class ApiError extends Error {
  constructor(
    public status: number,
    public kode: string,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Hanya 401 / belum_masuk yang berarti HP belum terdaftar; offline dan 5xx bukan. */
export function isUnregistered(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 401 || e.kode === "belum_masuk");
}

export function errText(e: unknown): string {
  return e instanceof ApiError ? e.message : "Terjadi kesalahan. Coba lagi.";
}

export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "offline", "Tidak ada internet. Perubahan belum tersimpan, coba lagi.");
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(data.kode ?? "galat"),
      String(data.pesan ?? "Gagal menghubungi server. Coba lagi."),
      data,
    );
  }
  return data as T;
}
