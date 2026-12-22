"use client";
import { confirmDialog } from "@/components/ui/Dialog";
import { useEffect, useRef, useState } from "react";
import { Brain, Mic, Plus, Send, Trash2, Trophy } from "lucide-react";

const MAX_MS = 120_000;
const MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export default function Composer({ onText, onVoice, onCreate, disabled }: {
  onText: (t: string) => void; onVoice: (b: Blob, mime: string, ms: number) => void; onCreate?: (k: "quiz" | "challenge") => void; disabled?: string;
}) {
  const [menu, setMenu] = useState(false);
  const [text, setText] = useState("");
  const [rec, setRec] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const cancelled = useRef(false);
  const started = useRef(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const onVoiceRef = useRef(onVoice); onVoiceRef.current = onVoice;

  useEffect(() => () => { cancelled.current = true; if (tick.current) clearInterval(tick.current); if (recorder.current?.state === "recording") recorder.current.stop(); }, []);

  function send() {
    const t = text.trim(); if (!t) return;
    onText(t); setText("");
  }

  async function start() {
    setErr("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setErr("L'enregistrement vocal n'est pas pris en charge sur ce navigateur.");
    // Explication avant la demande du système (seulement si le micro n'est pas déjà autorisé).
    const perm = await navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => p.state).catch(() => "prompt");
    if (perm === "prompt" && !(await confirmDialog({ title: "Envoyer un vocal", message: "QuizzBook a besoin du micro, seulement pendant l'enregistrement.", ok: "Continuer" }))) return;
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return setErr("Micro refusé. Tu peux l'autoriser dans les réglages du site ; le reste fonctionne normalement."); }
    const mime = MIMES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks.current = []; cancelled.current = false; started.current = Date.now();
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (tick.current) { clearInterval(tick.current); tick.current = null; }
      setRec(false);
      if (cancelled.current) return;
      const ms = Date.now() - started.current;
      if (ms < 700) return setErr("Message vocal trop court.");
      const type = (r.mimeType || mime || "audio/webm").split(";")[0];
      onVoiceRef.current(new Blob(chunks.current, { type }), type, Math.min(ms, MAX_MS));
    };
    recorder.current = r; r.start(); setRec(true); setSecs(0);
    tick.current = setInterval(() => {
      const ms = Date.now() - started.current; setSecs(Math.floor(ms / 1000));
      if (ms >= MAX_MS && r.state === "recording") r.stop();
    }, 250);
  }
  function stop(sendIt: boolean) { cancelled.current = !sendIt; if (recorder.current?.state === "recording") recorder.current.stop(); }

  if (disabled) return <div className="shrink-0 p-3 text-center text-sm" style={{ borderTop: "1px solid var(--line)", color: "var(--mute)" }}>{disabled}</div>;

  return (
    <div className="shrink-0 p-2" style={{ borderTop: "1px solid var(--line)", background: "var(--bg)" }}>
      {err && <p className="px-2 pb-1 text-xs font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
      {rec ? (
        <div className="flex items-center gap-2">
          <button className="icon-btn" style={{ color: "var(--bad)" }} onClick={() => stop(false)} aria-label="Annuler l'enregistrement"><Trash2 size={22} /></button>
          <span className="flex flex-1 items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 animate-pulse rounded-full" style={{ background: "var(--bad)" }} />Enregistrement… {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
          <button className="icon-btn" style={{ background: "var(--brand)", color: "var(--on-brand)" }} onClick={() => stop(true)} aria-label="Envoyer le vocal"><Send size={20} /></button>
        </div>
      ) : (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {onCreate && (
            <div className="relative shrink-0">
              <button type="button" className="icon-btn !h-11 !w-11" style={{ background: "var(--card)", border: "1px solid var(--line)" }} aria-label="Créer un quiz ou un défi" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
                <Plus size={22} className={`transition-transform ${menu ? "rotate-45" : ""}`} />
              </button>
              {menu && (
                <>
                  <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Fermer le menu" tabIndex={-1} onClick={() => setMenu(false)} />
                  <div role="menu" className="pop absolute bottom-[52px] left-0 z-20 w-52 overflow-hidden rounded-xl p-1" style={{ background: "var(--bg)", border: "1px solid var(--line)", boxShadow: "0 2px 8px rgba(0,0,0,.12)" }}>
                    <button type="button" role="menuitem" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-semibold active:bg-[var(--card)]" onClick={() => { setMenu(false); onCreate("quiz"); }}><Brain size={19} style={{ color: "var(--brand-ink)" }} />Créer un quiz</button>
                    <button type="button" role="menuitem" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-semibold active:bg-[var(--card)]" onClick={() => { setMenu(false); onCreate("challenge"); }}><Trophy size={19} style={{ color: "var(--brand-ink)" }} />Créer un défi</button>
                  </div>
                </>
              )}
            </div>
          )}
          <textarea className="field max-h-32 min-h-11 flex-1 resize-none !py-2.5" rows={1} placeholder="Message" value={text} maxLength={4000} aria-label="Message"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } }} />
          {text.trim() ? (
            <button type="submit" className="icon-btn !h-11 !w-11" style={{ background: "var(--brand)", color: "var(--on-brand)" }} aria-label="Envoyer"><Send size={20} /></button>
          ) : (
            <button type="button" className="icon-btn !h-11 !w-11" style={{ background: "var(--card)", border: "1px solid var(--line)" }} onClick={start} aria-label="Enregistrer un vocal"><Mic size={20} /></button>
          )}
        </form>
      )}
    </div>
  );
}
