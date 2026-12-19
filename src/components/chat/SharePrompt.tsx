"use client";
import { useEffect, useRef, useState } from "react";
import { Brain, Send, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { play } from "@/lib/sounds";

export type ShareTarget = { kind: "quiz" | "challenge"; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lit « ?share=quiz:<id> » ou « ?share=challenge:<id> » dans l'adresse (renvoyé par la création depuis une conversation). */
export function readShareParam(search: string): ShareTarget | null {
  const v = new URLSearchParams(search).get("share");
  const m = v?.match(/^(quiz|challenge):(.+)$/);
  return m && UUID.test(m[2]) ? { kind: m[1] as ShareTarget["kind"], id: m[2] } : null;
}

/** Après la création d'un quiz ou d'un défi depuis cette conversation : proposition de le partager ici, une seule fois. */
export default function SharePrompt({ convId, target, onClose }: { convId: string; target: ShareTarget; onClose: () => void }) {
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const lock = useRef(false);
  const key = `qb-shared:${convId}:${target.kind}:${target.id}`;

  useEffect(() => {
    // Déjà partagé (rechargement de la page, retour arrière…) : on ne propose pas une seconde fois.
    try { if (sessionStorage.getItem(key)) { onClose(); return; } } catch { /* stockage indisponible */ }
    const q = target.kind === "quiz" ? supabase.from("quizzes").select("title").eq("id", target.id).maybeSingle() : supabase.from("challenges").select("title").eq("id", target.id).maybeSingle();
    q.then(({ data }) => { if (data) setTitle((data as { title: string }).title); else onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function share() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErr("");
    const { error } = await supabase.rpc("send_message", {
      p_conv: convId, p_kind: target.kind, p_body: null, p_media_path: null, p_duration_ms: null,
      p_quiz: target.kind === "quiz" ? target.id : null, p_challenge: target.kind === "challenge" ? target.id : null,
    });
    if (error) { lock.current = false; setBusy(false); return setErr(error.message); }
    try { sessionStorage.setItem(key, "1"); } catch { /* stockage indisponible */ }
    play("message_out");
    onClose();
  }
  function later() { try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } onClose(); }

  if (title === null) return null;
  const Icon = target.kind === "quiz" ? Brain : Trophy;
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/55 p-3 sm:items-center">
      <div role="dialog" aria-modal="true" aria-label="Partager dans la conversation" className="pop w-full max-w-sm rounded-2xl p-5" style={{ background: "var(--bg)", border: "1px solid var(--line)" }}>
        <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Icon size={22} /></span>
        <h2 className="mt-3 text-lg font-bold">{target.kind === "quiz" ? "Quiz publié !" : "Défi créé !"}</h2>
        <p className="mt-1 break-words text-sm" style={{ color: "var(--mute)" }}>Le partager maintenant dans cette conversation : <b style={{ color: "var(--ink)" }}>« {title} »</b></p>
        {err && <p className="mt-2 text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        <div className="mt-4 flex gap-2">
          <button className="btn btn-ghost flex-1" onClick={later} disabled={busy}>Plus tard</button>
          <button className="btn btn-brand flex-1" onClick={share} disabled={busy}><Send size={17} />{busy ? "…" : "Partager"}</button>
        </div>
      </div>
    </div>
  );
}
