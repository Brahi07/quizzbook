"use client";
import { useEffect, useState } from "react";
import { Check, ImageOff, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { signMany } from "@/lib/media";
import { Loading } from "@/components/ui";
import Backdrop, { type ChatBg } from "@/components/chat/Backdrop";

/** Parcourir, prévisualiser, appliquer un arrière-plan à CETTE conversation (choix personnel), ou revenir au fond par défaut. */
export default function BackgroundPicker({ convId, uid, current, onClose, onChange }: {
  convId: string; uid: string; current: ChatBg | null; onClose: () => void; onChange: (bg: ChatBg | null) => void;
}) {
  const [list, setList] = useState<ChatBg[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<ChatBg | null>(current);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.from("chat_backgrounds").select("id,name,path,thumb_path").eq("active", true).order("created_at", { ascending: false }).returns<ChatBg[]>()
      .then(async ({ data, error }) => {
        if (error) setErr(error.message);
        const rows = data ?? []; setList(rows);
        if (rows.length) setThumbs(await signMany("chat-backgrounds", rows.map((r) => r.thumb_path)));
      });
  }, []);

  async function apply() {
    setBusy(true); setErr("");
    const { error } = sel
      ? await supabase.from("conversation_prefs").upsert({ user_id: uid, conversation_id: convId, background_id: sel.id, updated_at: new Date().toISOString() }, { onConflict: "user_id,conversation_id" })
      : await supabase.from("conversation_prefs").delete().match({ user_id: uid, conversation_id: convId });
    setBusy(false);
    if (error) return setErr(error.message);
    onChange(sel); onClose();
  }

  return (
    <div className="fixed inset-0 z-[58] flex items-end justify-center bg-black/55 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Arrière-plan de la discussion" className="pop flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl p-4 sm:rounded-2xl"
        style={{ background: "var(--bg)", border: "1px solid var(--line)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">Arrière-plan</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>

        <div className="relative mt-2 h-40 shrink-0 overflow-hidden rounded-xl" style={{ background: "var(--bg)", border: "1px solid var(--line)" }}>
          {sel && <Backdrop key={sel.id} bg={sel} />}
          <div className="relative flex h-full flex-col justify-center gap-2 px-3">
            <span className="w-fit max-w-[80%] rounded-2xl px-3 py-1.5 text-sm" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>Salut ! On fait un quiz ?</span>
            <span className="ml-auto w-fit max-w-[80%] rounded-2xl px-3 py-1.5 text-sm" style={{ background: "var(--brand-soft)" }}>Carrément 😄</span>
          </div>
        </div>

        {err && <p className="mt-2 text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {list === null ? <Loading /> : (
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => setSel(null)} aria-pressed={!sel} className="relative grid aspect-[3/4] place-items-center rounded-xl text-xs font-semibold" style={{ background: "var(--card)", border: `2px solid ${!sel ? "var(--brand)" : "var(--line)"}` }}>
                <span className="flex flex-col items-center gap-1"><ImageOff size={20} />Par défaut</span>
                {!sel && <Check size={16} className="absolute right-1.5 top-1.5" style={{ color: "var(--brand-ink)" }} />}
              </button>
              {list.map((b) => (
                <button key={b.id} type="button" onClick={() => setSel(b)} aria-pressed={sel?.id === b.id} className="relative aspect-[3/4] overflow-hidden rounded-xl" style={{ background: "var(--card)", border: `2px solid ${sel?.id === b.id ? "var(--brand)" : "var(--line)"}` }}>
                  {thumbs[b.thumb_path] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumbs[b.thumb_path]} alt={b.name ?? ""} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-0.5 text-left text-[11px] font-semibold text-white">{b.name}</span>
                  {sel?.id === b.id && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full" style={{ background: "var(--brand)", color: "var(--on-brand)" }}><Check size={13} strokeWidth={3} /></span>}
                </button>
              ))}
            </div>
          )}
          {list?.length === 0 && <p className="mt-3 text-center text-sm" style={{ color: "var(--mute)" }}>Aucun arrière-plan n&apos;est proposé pour le moment.</p>}
        </div>
        <button className="btn btn-brand mt-3 w-full" onClick={apply} disabled={busy || sel?.id === current?.id}>{busy ? "…" : sel ? "Appliquer à cette discussion" : "Revenir au fond par défaut"}</button>
      </div>
    </div>
  );
}
