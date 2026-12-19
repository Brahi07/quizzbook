"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Brain, Check, CheckCheck, Clock, Pause, Play, Trophy } from "lucide-react";
import { type Msg } from "@/lib/chat";
import { PHASE_LABEL, fmtDate, fmtDuration, phase } from "@/lib/challenges";
import { themeName, themeStyle } from "@/lib/quiz-themes";

type Creator = { username: string } | null;
export type Info = {
  quizzes: Record<string, { title: string; question_count: number; category: string; difficulty?: string; theme?: string; profiles?: Creator }>;
  challenges: Record<string, { title: string; visibility: string; starts_at?: string; ends_at?: string | null; participant_count?: number; profiles?: Creator; quizzes?: { theme?: string; question_count?: number } | null }>;
};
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
  const ts = q ? themeStyle(q.theme) : undefined;
  const cs = ch ? themeStyle(ch.quizzes?.theme) : undefined;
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
                <div className="flex min-w-52 flex-col gap-2 overflow-hidden rounded-xl p-3" style={ts ?? { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)" }}>
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase" style={{ color: ts ? "var(--ink)" : "var(--brand-ink)" }}><Brain size={14} />Quiz · {themeName(q?.theme)}</p>
                  <p className="break-words text-base font-extrabold leading-snug">{q?.title ?? "Quiz indisponible"}</p>
                  {q && <p className="text-xs" style={{ color: "var(--mute)" }}>Par {q.profiles?.username ?? "?"} · {q.question_count} question{q.question_count > 1 ? "s" : ""}{q.difficulty && <> · <span className="capitalize">{q.difficulty}</span></>}</p>}
                  {q && m.quiz_id && <Link href={`/quiz/${m.quiz_id}`} className={`btn !min-h-9 text-sm ${ts ? "" : "btn-brand"}`} style={ts ? { background: "#fff", color: "#172B3A" } : undefined} onClick={(e) => e.stopPropagation()}>Jouer au quiz</Link>}
                </div>
              )}
              {m.kind === "challenge" && (
                <div className="flex min-w-52 flex-col gap-2 overflow-hidden rounded-xl p-3" style={cs ?? { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)" }}>
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase" style={{ color: cs ? "var(--ink)" : "var(--brand-ink)" }}><Trophy size={14} />Défi{ch?.starts_at ? ` · ${PHASE_LABEL[phase({ starts_at: ch.starts_at, ends_at: ch.ends_at ?? null })]}` : ""}</p>
                  <p className="break-words text-base font-extrabold leading-snug">{ch?.title ?? "Défi"}</p>
                  {ch && <p className="text-xs" style={{ color: "var(--mute)" }}>Par {ch.profiles?.username ?? "?"} · {ch.visibility === "public" ? "Public" : "Sur invitation"}{ch.quizzes?.question_count ? ` · ${ch.quizzes.question_count} questions` : ""}{typeof ch.participant_count === "number" ? ` · ${ch.participant_count} participant${ch.participant_count > 1 ? "s" : ""}` : ""}{ch.ends_at ? ` · jusqu'au ${fmtDate(ch.ends_at)}` : ""}</p>}
                  {m.challenge_id && <Link href={`/defis/${m.challenge_id}`} className={`btn !min-h-9 text-sm ${cs ? "" : "btn-brand"}`} style={cs ? { background: "#fff", color: "#172B3A" } : undefined} onClick={(e) => e.stopPropagation()}>Participer au défi</Link>}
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
