"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Brain, Check, CheckCheck, Clock, Pause, Play, Trophy } from "lucide-react";
import { type Msg } from "@/lib/chat";
import { fmtDuration } from "@/lib/challenges";

export type Info = { quizzes: Record<string, { title: string; question_count: number; category: string }>; challenges: Record<string, { title: string; visibility: string }> };
export type Ticks = "pending" | "sent" | "delivered" | "read";

function Voice({ url, ms }: { url: string | null; ms: number }) {
  const a = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pct, setPct] = useState(0);
  useEffect(() => () => a.current?.pause(), []);
  function toggle() {
    const el = a.current; if (!el) return;
    if (playing) el.pause(); else el.play().catch(() => {});
  }
  return (
    <div className="flex min-w-48 items-center gap-2">
      <button onClick={toggle} disabled={!url} className="grid h-9 w-9 shrink-0 place-items-center rounded-full disabled:opacity-50" style={{ background: "var(--brand)", color: "var(--on-brand)" }} aria-label={playing ? "Pause" : "Écouter"}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "rgba(127,127,127,.35)" }}><div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--brand-ink)" }} /></div>
      <span className="text-xs tabular-nums">{fmtDuration(ms)}</span>
      {url && <audio ref={a} src={url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPct(0); }}
        onTimeUpdate={(e) => setPct((e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100)} />}
    </div>
  );
}

export default function Bubble({ m, mine, name, showName, ticks, voiceUrl, info, onSelect, onRetry }: {
  m: Msg; mine: boolean; name: string; showName: boolean; ticks: Ticks; voiceUrl: string | null; info: Info;
  onSelect: () => void; onRetry: () => void;
}) {
  const time = new Date(m.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const deleted = !!m.deleted_at;
  const q = m.quiz_id ? info.quizzes[m.quiz_id] : null;
  const ch = m.challenge_id ? info.challenges[m.challenge_id] : null;
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className="max-w-[82%]">
        {showName && !mine && <p className="mb-0.5 px-1 text-xs font-semibold" style={{ color: "var(--accent)" }}>{name}</p>}
        <div onClick={mine && !deleted ? onSelect : undefined} className="rounded-2xl px-3 py-2 text-[15px]"
          style={{ background: mine ? "var(--brand-soft)" : "var(--card)", border: `1px solid ${mine ? "transparent" : "var(--line)"}`, borderBottomRightRadius: mine ? 4 : undefined, borderBottomLeftRadius: mine ? undefined : 4 }}>
          {deleted ? <p className="italic" style={{ color: "var(--mute)" }}>Message supprimé</p> : (
            <>
              {m.kind === "text" && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
              {m.kind === "voice" && <Voice url={voiceUrl} ms={m.duration_ms ?? 0} />}
              {m.kind === "quiz" && (
                <div className="flex min-w-48 flex-col gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase" style={{ color: "var(--brand-ink)" }}><Brain size={14} />Quiz</p>
                  <p className="break-words font-bold">{q?.title ?? "Quiz indisponible"}</p>
                  {q && <p className="text-xs" style={{ color: "var(--mute)" }}>{q.category} · {q.question_count} question{q.question_count > 1 ? "s" : ""}</p>}
                  {q && m.quiz_id && <Link href={`/quiz/${m.quiz_id}`} className="btn btn-brand !min-h-9 text-sm" onClick={(e) => e.stopPropagation()}>Jouer</Link>}
                </div>
              )}
              {m.kind === "challenge" && (
                <div className="flex min-w-48 flex-col gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase" style={{ color: "var(--brand-ink)" }}><Trophy size={14} />Défi</p>
                  <p className="break-words font-bold">{ch?.title ?? "Défi"}</p>
                  {m.challenge_id && <Link href={`/defis/${m.challenge_id}`} className="btn btn-brand !min-h-9 text-sm" onClick={(e) => e.stopPropagation()}>Voir le défi</Link>}
                </div>
              )}
            </>
          )}
          <p className="mt-1 flex items-center justify-end gap-1 text-[11px]" style={{ color: "var(--mute)" }}>
            {time}
            {mine && !deleted && (ticks === "pending" ? <Clock size={12} /> : ticks === "sent" ? <Check size={14} /> : <CheckCheck size={14} style={{ color: ticks === "read" ? "var(--brand-ink)" : undefined }} />)}
          </p>
        </div>
        {m.failed && <button className="mt-1 flex items-center gap-1 text-xs font-semibold" style={{ color: "var(--bad)" }} onClick={onRetry}><AlertCircle size={13} />Non envoyé · Réessayer</button>}
      </div>
    </div>
  );
}
