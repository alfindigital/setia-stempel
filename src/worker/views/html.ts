export function esc(s: string | null | undefined): string {
  return (s ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string,
  );
}

const CSS = `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f5f5f4;color:#1c1917}
.top{background:var(--brand);color:#fff;padding:20px 16px}.top .in{max-width:420px;margin:0 auto;display:flex;gap:12px;align-items:center}
.top img{width:44px;height:44px;border-radius:12px;background:#fff;object-fit:cover}.top h1{margin:0;font-size:20px}.top p{margin:2px 0 0;opacity:.9;font-size:14px}
.wrap{max-width:420px;margin:0 auto;padding:16px}.card{background:#fff;border-radius:16px;padding:16px;margin-bottom:12px;box-shadow:0 1px 2px rgb(0 0 0/.06)}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:12px 0}
.slot{aspect-ratio:1;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;border:2px dashed #d6d3d1}
.slot.on{border:2px solid var(--brand);background:#fff}.big{font-size:22px;font-weight:700;margin:4px 0;line-height:1.3}
.qr{display:flex;justify-content:center}.qr svg{width:220px;height:220px}
.btn{display:block;width:100%;min-height:48px;padding:12px;border-radius:12px;border:0;background:var(--brand);color:#fff;font-size:16px;font-weight:600;text-align:center;text-decoration:none;margin-top:8px;cursor:pointer}
.btn.alt{background:#fff;color:#1c1917;border:2px solid #d6d3d1}.muted{color:#57534e;font-size:14px;line-height:1.5}.err{color:#b91c1c;font-weight:600}
label{display:block;font-weight:600;margin-top:12px}input{width:100%;min-height:48px;font-size:16px;padding:10px 12px;border:1px solid #a8a29e;border-radius:10px;margin-top:4px}
details{margin-top:8px}summary{cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center}
a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #1c1917;outline-offset:2px;box-shadow:0 0 0 5px #fff}.linkbtn{background:none;border:0;color:#57534e;text-decoration:underline;font-size:14px;padding:12px 0;cursor:pointer;min-height:44px}`;

export function page(o: { title: string; color: string; body: string; head?: string }): string {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="${esc(o.color)}"><title>${esc(o.title)}</title>${o.head ?? ""}<style>${CSS}</style></head><body style="--brand:${esc(o.color)}">${o.body}</body></html>`;
}

export const DEFAULT_COLOR = "#0F766E";
