"use client";
import { useEffect, useState } from "react";

type Opts = { title: string; message?: string; ok?: string; cancel?: string | null; danger?: boolean; input?: { type: string; placeholder: string; minLength?: number } };
type Pending = Opts & { resolve: (v: string | null) => void };
let open: ((p: Pending) => void) | null = null;

const ask = (o: Opts) => new Promise<string | null>((resolve) => { if (open) open({ ...o, resolve }); else resolve(null); });
export const confirmDialog = async (o: Opts) => (await ask(o)) !== null;
export const promptDialog = (o: Opts) => ask(o);
export const alertDialog = async (title: string) => { await ask({ title, cancel: null }); };

/** Fenêtre de confirmation aux couleurs du thème (remplace confirm / prompt / alert du navigateur). */
export function DialogHost() {
  const [d, setD] = useState<Pending | null>(null);
  const [value, setValue] = useState("");
  useEffect(() => { open = (p) => { setValue(""); setD(p); }; return () => { open = null; }; }, []);
  useEffect(() => {
    if (!d) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { d.resolve(null); setD(null); } };
    addEventListener("keydown", esc); return () => removeEventListener("keydown", esc);
  }, [d]);
  if (!d) return null;
  const close = (v: string | null) => { d.resolve(v); setD(null); };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 p-3 sm:items-center" onClick={() => close(null)}>
      <form role="dialog" aria-modal="true" aria-label={d.title} className="pop w-full max-w-sm rounded-2xl p-5"
        style={{ background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)" }}
        onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); close(value); }}>
        <h2 className="text-lg font-bold">{d.title}</h2>
        {d.message && <p className="mt-1 text-sm" style={{ color: "var(--mute)" }}>{d.message}</p>}
        {d.input && <input autoFocus required className="field mt-3" type={d.input.type} placeholder={d.input.placeholder} minLength={d.input.minLength} value={value} onChange={(e) => setValue(e.target.value)} />}
        <div className="mt-4 flex gap-2">
          {d.cancel !== null && <button type="button" className="btn btn-ghost flex-1" onClick={() => close(null)}>{d.cancel ?? "Annuler"}</button>}
          <button type="submit" autoFocus={!d.input} className={`btn flex-1 ${d.danger ? "btn-bad" : "btn-brand"}`}>{d.ok ?? "OK"}</button>
        </div>
      </form>
    </div>
  );
}
