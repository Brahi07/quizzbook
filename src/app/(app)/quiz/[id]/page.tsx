"use client";
import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, RotateCcw, Send, Share2, Trophy, UserPlus, X } from "lucide-react";
import { alertDialog } from "@/components/ui/Dialog";
import { Loading } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { rpcRetry } from "@/lib/rpc";
import { loadSounds, play } from "@/lib/sounds";
import { publicBgUrl } from "@/lib/media";
import { answerStyle, rightBadge, themeStyle, wrongBadge } from "@/lib/quiz-themes";
import ShareToChat from "@/components/ShareToChat";
import GuestGate, { AuthPrompt } from "@/components/GuestGate";
import { useAuth } from "@/lib/auth-state";

type Q = { id: string; position: number; text: string; quiz_answers: { id: string; position: number; text: string }[] };
type Review = { question_id: string; position: number; text: string; explanation: string | null; correct_answer_id: string; given_answer_id: string | null; is_correct: boolean };
type Result = { score: number; total: number; pct: number; wrong: number; duration_ms: number; new_record: boolean; review: Review[]; challenge_id?: string | null };
type Locked = { answer_id: string; is_correct: boolean; correct_answer_id?: string };

export default function Play({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ attempt?: string; challenge?: string; first?: string }> }) {
  const { id } = use(params);
  const { attempt: attemptParam, challenge: challengeParam, first: firstParam } = use(searchParams);
  const { loggedIn } = useAuth();
  const guest = !loggedIn;
  const [prompt, setPrompt] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const expl = useRef<Record<string, string | null>>({});
  const lockedRef = useRef<Record<string, Locked>>({});
  const [title, setTitle] = useState(""); const [bg, setBg] = useState<string | null>(null); const [sending, setSending] = useState(false); const [qs, setQs] = useState<Q[]>([]);
  const [i, setI] = useState(0);
  const [theme, setTheme] = useState("default");
  const [locked, setLocked] = useState<Record<string, Locked>>({});
  const [attempt, setAttempt] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null); const [netError, setNetError] = useState("");
  const inFlight = useRef(false);
  const touch = useRef(0);
  const paramUsed = useRef(false);
  const finishing = useRef(false);

  async function init() {
    if (guest && challengeParam) return; // les défis demandent un compte (message affiché plus bas)
    setError(""); setResult(null); setI(0); setLocked({}); finishing.current = false;
    // Titre et questions demandés en même temps : un aller-retour de moins avant de jouer.
    const [{ data: quiz, error: e1 }, { data, error: e2 }] = await Promise.all([
      supabase.from("quizzes").select("title,bg_image_path,theme").eq("id", id).single(),
      supabase.from("quiz_questions").select("id,position,text,quiz_answers(id,position,text)").eq("quiz_id", id).order("position").returns<Q[]>(),
    ]);
    if (e1 || !quiz) return setError("Quiz introuvable.");
    setTitle(quiz.title); setBg(publicBgUrl(quiz.bg_image_path)); setTheme(quiz.theme ?? "default");
    if (e2 || !data) return setError("Impossible de charger les questions.");
    const questions = data.map((q) => ({ ...q, quiz_answers: [...q.quiz_answers].sort((a, b) => a.position - b.position) }));
    setQs(questions);

    // Visiteur : partie sans enregistrement. La première réponse donnée dans le fil (?first=) est rejouée telle quelle.
    if (guest) {
      startedAt.current = Date.now(); expl.current = {};
      const prior: Record<string, Locked> = {};
      const q1 = questions[0];
      if (firstParam && !paramUsed.current && q1?.quiz_answers.some((a) => a.id === firstParam)) {
        paramUsed.current = true;
        const { data: g } = await supabase.rpc("guest_answer", { p_quiz: id, p_question: q1.id, p_answer: firstParam });
        const r = g as { is_correct: boolean; correct_answer_id: string; explanation: string | null } | null;
        if (r) { prior[q1.id] = { answer_id: firstParam, is_correct: r.is_correct, correct_answer_id: r.correct_answer_id }; expl.current[q1.id] = r.explanation; }
      }
      setAttempt("guest"); setLocked(prior);
      const open = questions.findIndex((x) => !prior[x.id]);
      setI(open === -1 ? Math.max(questions.length - 1, 0) : open);
      return;
    }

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
      // Un quiz joué dans un défi démarre une tentative de défi : elle alimente le classement, jamais le record personnel.
      const { data: started, error: e3 } = challengeParam
        ? await supabase.rpc("start_challenge_attempt", { p_challenge: challengeParam })
        : await supabase.rpc("start_attempt", { p_quiz_id: id });
      if (e3) return setError(e3.message);
      aid = started as string; prior = {};
    }
    setAttempt(aid); setLocked(prior);
    const firstOpen = questions.findIndex((q) => !prior[q.id]);
    setI(firstOpen === -1 ? Math.max(questions.length - 1, 0) : firstOpen);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadSounds(); init(); }, [id]);

  lockedRef.current = locked;
  const q = qs[i];
  const last = i === qs.length - 1;
  const answeredAll = qs.length > 0 && qs.every((x) => locked[x.id]);

  async function finish() {
    if (!attempt || finishing.current) return;
    finishing.current = true; setBusy(true);
    if (guest) {
      // Résultat calculé ici : rien n'est enregistré pour un visiteur.
      const l = lockedRef.current;
      const score = qs.filter((x) => l[x.id]?.is_correct).length;
      const review: Review[] = qs.map((x) => ({ question_id: x.id, position: x.position, text: x.text, explanation: expl.current[x.id] ?? null,
        correct_answer_id: l[x.id]?.correct_answer_id ?? "", given_answer_id: l[x.id]?.answer_id ?? null, is_correct: !!l[x.id]?.is_correct }));
      play("finish");
      setResult({ score, total: qs.length, pct: Math.round((score * 100) / Math.max(qs.length, 1)), wrong: qs.length - score, duration_ms: Date.now() - startedAt.current, new_record: false, review });
      setBusy(false); return;
    }
    setNetError("");
    const { data, error } = await rpcRetry("submit_attempt", { p_attempt_id: attempt, p_answers: [] }, 3, 10000);
    if (error) { setNetError("Le score n'a pas pu être envoyé. Touche « Terminer » pour réessayer."); finishing.current = false; }
    else { const r = data as Result; play(r.new_record ? "record" : "finish"); setResult(r); }
    setBusy(false);
  }

  async function choose(answerId: string) {
    if (!attempt || !q || locked[q.id] || busy || inFlight.current) return;
    // Le bouton touché s'allume avant tout échange avec le serveur.
    inFlight.current = true; setBusy(true); setPending(answerId); setNetError("");
    const { data, error } = guest
      ? await rpcRetry("guest_answer", { p_quiz: id, p_question: q.id, p_answer: answerId })
      : await rpcRetry("answer_question", { p_attempt_id: attempt, p_question_id: q.id, p_answer_id: answerId });
    inFlight.current = false; setBusy(false); setPending(null);
    if (error) return setNetError(error.message);
    const r = data as { is_correct: boolean; correct_answer_id: string; answer_id?: string; explanation?: string | null };
    if (guest) expl.current[q.id] = r.explanation ?? null;
    // Couleur et son partent du même événement, dans le même instant : le son est déjà en mémoire.
    play(r.is_correct ? "correct" : "wrong");
    setLocked((l) => ({ ...l, [q.id]: { answer_id: r.answer_id ?? answerId, is_correct: r.is_correct, correct_answer_id: r.correct_answer_id } }));
    // Pause de lecture du résultat, puis question suivante ; à la dernière, le score est calculé par le serveur.
    setTimeout(() => { if (last) finish(); else { play("swipe"); setI((n) => n + 1); } }, 1000);
  }

  const next = () => { if (q && locked[q.id] && !last) { play("swipe"); setI(i + 1); } };
  const prev = () => { if (i > 0) { play("swipe"); setI(i - 1); } };

  const router = useRouter();
  const go = (to: "/signup" | "/login") => router.push(`${to}?next=${encodeURIComponent(location.pathname)}`);

  async function share() {
    const url = `${location.origin}/quiz/${id}`;
    const text = result ? `J'ai eu ${result.score}/${result.total} sur « ${title} » ! Fais mieux :` : title;
    try { if (navigator.share) await navigator.share({ title, text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); await alertDialog("Lien copié !"); } } catch { /* partage annulé */ }
  }

  if (guest && challengeParam) return <GuestGate what="Les défis" />;
  if (error) return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"><p>{error}</p><div className="flex gap-2"><Link href="/" className="btn btn-ghost">Retour</Link><button className="btn btn-brand" onClick={() => { paramUsed.current = true; init(); }}>Réessayer</button></div></div>;
  if (!q && !result) return <Loading />;

  if (result) {
    const mm = Math.floor(result.duration_ms / 60000), ss = Math.round((result.duration_ms % 60000) / 1000);
    return (
      <div className="pop min-h-0 flex-1 overflow-y-auto p-4">
        <div className="card !p-6 text-center">
          <p className="break-words text-sm" style={{ color: "var(--mute)" }}>{title}</p>
          <p className="mt-2 text-5xl font-extrabold" style={{ color: "var(--brand-ink)" }}>{result.pct}%</p>
          <p className="mt-2 text-sm"><b style={{ color: "var(--ok)" }}>{result.score} bonnes</b> · <b style={{ color: "var(--bad)" }}>{result.wrong} mauvaises</b> · {mm}:{String(ss).padStart(2, "0")}</p>
          {result.new_record && <p className="chip chip-brand mt-3 gap-1.5 !text-sm"><Trophy size={15} />Nouveau record personnel !</p>}
          {result.challenge_id && <Link href={`/defis/${result.challenge_id}`} className="btn btn-brand mt-5 w-full"><Trophy size={18} />Voir le classement du défi</Link>}
          <div className="mt-3 flex gap-2">
            {!result.challenge_id && <button className="btn btn-brand flex-1" onClick={() => { paramUsed.current = true; init(); }}><RotateCcw size={18} />Rejouer</button>}
            <button className="btn btn-ghost flex-1" style={{ background: "var(--bg)" }} onClick={share}><Share2 size={18} />Partager</button>
            <button className="btn btn-ghost" style={{ background: "var(--bg)" }} onClick={() => (guest ? setPrompt("envoyer un quiz dans une discussion") : setSending(true))} aria-label="Envoyer dans un chat"><Send size={18} /></button>
          </div>
          {guest && (
            <div className="mt-4 rounded-xl p-4 text-left" style={{ background: "var(--brand-soft)" }}>
              <p className="font-bold" style={{ color: "var(--brand-ink)" }}>Ce score n&apos;est pas enregistré</p>
              <p className="mt-1 text-sm" style={{ color: "var(--ink)" }}>Avec un compte gratuit : records personnels, défis entre amis, messagerie et ton propre profil.</p>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-brand flex-1" onClick={() => go("/signup")}><UserPlus size={18} />S&apos;inscrire</button>
                <button className="btn btn-ghost flex-1" style={{ background: "var(--bg)" }} onClick={() => go("/login")}>Se connecter</button>
              </div>
            </div>
          )}
          {prompt && <AuthPrompt action={prompt} onClose={() => setPrompt(null)} />}
          {sending && <ShareToChat kind={result.challenge_id ? "challenge" : "quiz"} id={result.challenge_id ?? id} title={title} onClose={() => setSending(false)} />}
        </div>
        <h3 className="mb-2 mt-6 font-bold">Correction</h3>
        <div className="flex flex-col gap-2 pb-4">
          {result.review.map((r) => {
            const src = qs.find((x) => x.id === r.question_id);
            const txt = (aid: string | null) => src?.quiz_answers.find((a) => a.id === aid)?.text ?? "—";
            return (
              <div key={r.question_id} className="card" style={{ borderLeft: `4px solid ${r.is_correct ? "var(--ok)" : "var(--bad)"}` }}>
                <p className="break-words font-semibold">{r.position}. {r.text}</p>
                {!r.is_correct && <p className="mt-1 text-sm" style={{ color: "var(--bad)" }}>Ta réponse : {txt(r.given_answer_id)}</p>}
                <p className="text-sm" style={{ color: "var(--ok)" }}>Bonne réponse : {txt(r.correct_answer_id)}</p>
                {r.explanation && <p className="mt-1 text-sm" style={{ color: "var(--mute)" }}>{r.explanation}</p>}
              </div>
            );
          })}
        </div>
        <Link href={result.challenge_id ? `/defis/${result.challenge_id}` : "/"} className="btn btn-ghost w-full">{result.challenge_id ? "Retour au défi" : "Retour au fil"}</Link>
      </div>
    );
  }

  const lk = locked[q.id];
  const th = bg ? undefined : themeStyle(theme);
  const over = !!bg || !!th;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-3" style={bg ? { color: "#fff" } : th}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touch.current; if (dx < -60) next(); else if (dx > 60) prev(); }}>
      {bg && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" decoding="async" />
          <div className="absolute inset-0" style={{ background: "linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.7))" }} />
        </>
      )}
      <div className="relative flex h-14 shrink-0 items-center gap-2">
        <Link href={challengeParam ? `/defis/${challengeParam}` : "/"} aria-label="Quitter" className="icon-btn -ml-2"><X size={22} /></Link>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--line)" }}><div className="h-full rounded-full transition-all" style={{ width: `${(Object.keys(locked).length / qs.length) * 100}%`, background: "var(--brand)" }} /></div>
        <span className="pl-1 text-sm font-semibold tabular-nums">{i + 1} / {qs.length}</span>
      </div>
      <div key={q.id} className="pop relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="my-auto flex flex-col gap-5 py-2">
          <h2 className="break-words text-center text-[22px] font-extrabold leading-snug" style={bg ? { textShadow: "0 1px 8px rgba(0,0,0,.6)" } : undefined}>{q.text}</h2>
          <div className="flex flex-col gap-2.5">
            {q.quiz_answers.map((a) => {
              const picked = lk?.answer_id === a.id;
              const isRight = !!lk && (lk.correct_answer_id ? a.id === lk.correct_answer_id : picked && lk.is_correct);
              const isWrong = !!lk && picked && !isRight;
              return (
                <button key={a.id} onClick={() => choose(a.id)} disabled={!!lk || busy}
                  className={`flex min-h-[52px] items-center justify-between gap-2 rounded-xl px-4 py-3 text-left font-semibold transition active:scale-[.98] disabled:cursor-default ${isWrong ? "shake" : ""}`}
                  style={answerStyle(over, isRight ? "right" : isWrong ? "wrong" : lk && !picked ? "dim" : pending === a.id ? "picked" : "idle")}>
                  <span className="min-w-0 break-words">{a.text}</span>
                  {!lk && pending === a.id && <Loader2 size={19} className="shrink-0 animate-spin" />}
                  {isRight && <Check size={19} className="shrink-0" style={{ color: rightBadge(over) }} />}
                  {isWrong && <X size={19} className="shrink-0" style={{ color: wrongBadge(over) }} />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {netError && <p role="alert" className="relative rounded-lg px-3 py-2 text-center text-sm font-semibold" style={{ background: "var(--card)", color: "var(--bad)" }}>{netError}</p>}
      <div className="relative flex shrink-0 items-center justify-between gap-3 pt-3">
        <button className="btn btn-ghost" onClick={prev} disabled={i === 0} aria-label="Précédente"><ArrowLeft size={18} /></button>
        <p className="text-xs" style={{ color: bg ? "rgba(255,255,255,.8)" : "var(--mute)" }}>Balaie vers la gauche →</p>
        {answeredAll && last ? <button className="btn btn-brand" onClick={finish} disabled={busy}>{busy ? "…" : "Terminer"}</button>
          : <button className="btn btn-brand" onClick={next} disabled={!lk || last} aria-label="Suivante"><ArrowRight size={18} /></button>}
      </div>
    </div>
  );
}
