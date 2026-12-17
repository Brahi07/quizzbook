"use client";
import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Share2, RotateCcw } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { loadSounds, play } from "@/lib/sounds";

type Q = { id: string; position: number; text: string; quiz_answers: { id: string; position: number; text: string }[] };
type Review = { question_id: string; position: number; text: string; explanation: string | null; correct_answer_id: string; given_answer_id: string | null; is_correct: boolean };
type Result = { score: number; total: number; pct: number; wrong: number; duration_ms: number; new_record: boolean; review: Review[] };
type Locked = { answer_id: string; is_correct: boolean; correct_answer_id?: string };

export default function Play({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ attempt?: string }> }) {
  const { id } = use(params);
  const { attempt: attemptParam } = use(searchParams);
  const [title, setTitle] = useState(""); const [qs, setQs] = useState<Q[]>([]);
  const [i, setI] = useState(0);
  const [locked, setLocked] = useState<Record<string, Locked>>({});
  const [attempt, setAttempt] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const touch = useRef(0);
  const paramUsed = useRef(false);
  const finishing = useRef(false);

  async function init() {
    setError(""); setResult(null); setI(0); setLocked({}); finishing.current = false;
    const { data: quiz, error: e1 } = await supabase.from("quizzes").select("title").eq("id", id).single();
    if (e1 || !quiz) return setError("Quiz introuvable.");
    setTitle(quiz.title);
    const { data, error: e2 } = await supabase.from("quiz_questions").select("id,position,text,quiz_answers(id,position,text)").eq("quiz_id", id).order("position").returns<Q[]>();
    if (e2 || !data) return setError("Impossible de charger les questions.");
    const questions = data.map((q) => ({ ...q, quiz_answers: [...q.quiz_answers].sort((a, b) => a.position - b.position) }));
    setQs(questions);

    // Reprise d'une partie commencée depuis le fil (une seule fois ; « Rejouer » repart de zéro)
    let aid: string | null = null; let prior: Record<string, Locked> = {};
    if (attemptParam && !paramUsed.current) {
      paramUsed.current = true;
      const { data: att } = await supabase.from("quiz_attempts").select("id,status,quiz_id").eq("id", attemptParam).maybeSingle();
      if (att && att.quiz_id === id && att.status === "started") {
        aid = att.id;
        const { data: done } = await supabase.from("quiz_attempt_answers").select("question_id,answer_id,is_correct").eq("attempt_id", att.id);
        (done ?? []).forEach((d) => { if (d.answer_id) prior[d.question_id] = { answer_id: d.answer_id, is_correct: d.is_correct }; });
      }
    }
    if (!aid) {
      const { data: started, error: e3 } = await supabase.rpc("start_attempt", { p_quiz_id: id });
      if (e3) return setError(e3.message);
      aid = started as string; prior = {};
    }
    setAttempt(aid); setLocked(prior);
    const firstOpen = questions.findIndex((q) => !prior[q.id]);
    setI(firstOpen === -1 ? Math.max(questions.length - 1, 0) : firstOpen);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadSounds(); init(); }, [id]);

  const q = qs[i];
  const last = i === qs.length - 1;
  const answeredAll = qs.length > 0 && qs.every((x) => locked[x.id]);

  async function finish() {
    if (!attempt || finishing.current) return;
    finishing.current = true; setBusy(true);
    const { data, error } = await supabase.rpc("submit_attempt", { p_attempt_id: attempt, p_answers: [] });
    if (error) { setError(error.message); finishing.current = false; } else setResult(data as Result);
    setBusy(false);
  }

  async function choose(answerId: string) {
    if (!attempt || !q || locked[q.id] || busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("answer_question", { p_attempt_id: attempt, p_question_id: q.id, p_answer_id: answerId });
    setBusy(false);
    if (error) return setError(error.message);
    const r = data as { is_correct: boolean; correct_answer_id: string };
    setLocked((l) => ({ ...l, [q.id]: { answer_id: answerId, is_correct: r.is_correct, correct_answer_id: r.correct_answer_id } }));
    play(r.is_correct ? "correct" : "wrong");
    // Question suivante automatiquement ; à la dernière, le score est calculé par le serveur.
    setTimeout(() => { if (last) finish(); else { play("swipe"); setI((n) => n + 1); } }, 1000);
  }

  const next = () => { if (q && locked[q.id] && !last) { play("swipe"); setI(i + 1); } };
  const prev = () => { if (i > 0) { play("swipe"); setI(i - 1); } };

  async function share() {
    const url = `${location.origin}/quiz/${id}`;
    const text = result ? `J'ai eu ${result.score}/${result.total} sur « ${title} » ! Fais mieux :` : title;
    try { if (navigator.share) await navigator.share({ title, text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); alert("Lien copié !"); } } catch { /* partage annulé */ }
  }

  if (error) return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"><p>{error}</p><div className="flex gap-2"><Link href="/" className="btn btn-ghost">Retour</Link><button className="btn btn-brand" onClick={() => { paramUsed.current = true; init(); }}>Réessayer</button></div></div>;
  if (!q && !result) return <div className="grid flex-1 place-items-center" style={{ color: "var(--mute)" }}>Chargement…</div>;

  if (result) {
    const mm = Math.floor(result.duration_ms / 60000), ss = Math.round((result.duration_ms % 60000) / 1000);
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-5 pop">
        <div className="rounded-3xl p-6 text-center" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>
          <p className="text-sm" style={{ color: "var(--mute)" }}>{title}</p>
          <p className="mt-2 text-6xl font-black" style={{ color: "var(--accent)" }}>{result.pct}%</p>
          <p className="mt-2">✅ {result.score} bonnes · ❌ {result.wrong} mauvaises · ⏱ {mm}:{String(ss).padStart(2, "0")}</p>
          {result.new_record && <p className="mt-3 inline-block rounded-full px-4 py-1 text-sm font-bold" style={{ background: "var(--brand)" }}>🏆 Nouveau record personnel !</p>}
          <div className="mt-5 flex gap-2"><button className="btn btn-brand flex-1" onClick={() => { paramUsed.current = true; init(); }}><RotateCcw size={18} />Rejouer</button><button className="btn btn-ghost flex-1" onClick={share}><Share2 size={18} />Partager</button></div>
        </div>
        <h3 className="mb-2 mt-6 font-bold">Correction</h3>
        <div className="flex flex-col gap-3 pb-4">
          {result.review.map((r) => {
            const src = qs.find((x) => x.id === r.question_id);
            const txt = (aid: string | null) => src?.quiz_answers.find((a) => a.id === aid)?.text ?? "—";
            return (
              <div key={r.question_id} className="rounded-2xl p-4" style={{ background: "var(--card)", border: `1px solid ${r.is_correct ? "var(--ok)" : "var(--bad)"}` }}>
                <p className="font-semibold">{r.position}. {r.text}</p>
                {!r.is_correct && <p className="mt-1 text-sm" style={{ color: "var(--bad)" }}>Ta réponse : {txt(r.given_answer_id)}</p>}
                <p className="text-sm" style={{ color: "var(--ok)" }}>Bonne réponse : {txt(r.correct_answer_id)}</p>
                {r.explanation && <p className="mt-1 text-sm" style={{ color: "var(--mute)" }}>{r.explanation}</p>}
              </div>
            );
          })}
        </div>
        <Link href="/" className="btn btn-ghost w-full">Retour au fil</Link>
      </div>
    );
  }

  const lk = locked[q.id];
  return (
    <div className="flex min-h-0 flex-1 flex-col p-5"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touch.current; if (dx < -60) next(); else if (dx > 60) prev(); }}>
      <div className="flex items-center gap-3">
        <Link href="/" aria-label="Quitter"><ArrowLeft /></Link>
        <div className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: "var(--line)" }}><div className="h-full rounded-full transition-all" style={{ width: `${(Object.keys(locked).length / qs.length) * 100}%`, background: "var(--brand)" }} /></div>
        <span className="text-sm" style={{ color: "var(--mute)" }}>{i + 1}/{qs.length}</span>
      </div>
      <div key={q.id} className="pop flex flex-1 flex-col justify-center gap-6">
        <h2 className="text-2xl font-bold leading-snug">{q.text}</h2>
        <div className="flex flex-col gap-3">
          {q.quiz_answers.map((a) => {
            const picked = lk?.answer_id === a.id;
            const isRight = lk && (lk.correct_answer_id ? a.id === lk.correct_answer_id : picked && lk.is_correct);
            const bg = !lk ? "var(--card)" : isRight ? "var(--ok)" : picked ? "var(--bad)" : "var(--card)";
            return <button key={a.id} onClick={() => choose(a.id)} disabled={!!lk || busy} className="rounded-2xl px-4 py-4 text-left font-medium transition active:scale-[.98] disabled:cursor-default" style={{ background: bg, border: `1px solid ${lk && (isRight || picked) ? bg : "var(--line)"}`, opacity: lk && !isRight && !picked ? 0.6 : 1 }}>{a.text}</button>;
          })}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 pt-3">
        <button className="btn btn-ghost" onClick={prev} disabled={i === 0} aria-label="Précédente"><ArrowLeft size={18} /></button>
        <p className="text-xs" style={{ color: "var(--mute)" }}>Balaie vers la gauche →</p>
        {answeredAll && last ? <button className="btn btn-brand" onClick={finish} disabled={busy}>{busy ? "…" : "Terminer"}</button>
          : <button className="btn btn-brand" onClick={next} disabled={!lk || last} aria-label="Suivante"><ArrowRight size={18} /></button>}
      </div>
    </div>
  );
}
