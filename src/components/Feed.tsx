"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brain, Check, Heart, Search, Share2, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { FeedQuiz } from "@/lib/types";
import { isMuted, loadSounds, play, setMuted } from "@/lib/sounds";
import StoriesRail from "@/components/StoriesRail";
import InstallButton from "@/components/InstallButton";
import { alertDialog } from "@/components/ui/Dialog";
import { Avatar, EmptyState, Loading, Logo } from "@/components/ui";

const PAGE = 8;
const COLS = "id,title,description,category,difficulty,question_count,play_count,like_count,comment_count,published_at,creator_id,profiles:creator_id(username,avatar_url,qb_id),quiz_questions(id,position,text,quiz_answers(id,position,text))";

type Card = FeedQuiz & { key: string };
type Result = { picked: string; correct: string; ok: boolean };

export default function Feed() {
  const router = useRouter();
  const [items, setItems] = useState<Card[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [empty, setEmpty] = useState(false);
  const [muted, setMutedState] = useState(false);
  const loadingRef = useRef(false);
  const doneRef = useRef(false);
  const epoch = useRef(0);
  const cursor = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastIdx = useRef(0);

  useEffect(() => { loadSounds(); setMutedState(isMuted()); }, []);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true; setError("");
    // Fil sans fin : quand on arrive au bout, on repart du début plutôt que d'afficher un écran de fin.
    if (doneRef.current) { doneRef.current = false; cursor.current = null; epoch.current += 1; }
    let q = supabase.from("quizzes").select(COLS).eq("status", "published").eq("quiz_questions.position", 1)
      .order("published_at", { ascending: false }).limit(PAGE);
    if (cursor.current) q = q.lt("published_at", cursor.current);
    const { data, error } = await q.returns<FeedQuiz[]>();
    if (error) setError("Impossible de charger les quiz. Vérifie ta connexion.");
    else {
      const rows = data.filter((d) => d.quiz_questions?.[0]?.quiz_answers?.length);
      if (data.length < PAGE) doneRef.current = true;
      if (data.length) cursor.current = data[data.length - 1].published_at;
      if (!rows.length && !items.length && data.length === 0) setEmpty(true);
      if (rows.length) {
        const ep = epoch.current;
        setItems((prev) => [...prev, ...rows.map((r) => ({ ...r, key: `${r.id}-${ep}` }))]);
        const { data: l } = await supabase.from("likes").select("quiz_id").in("quiz_id", rows.map((d) => d.id));
        if (l) setLiked((s) => new Set([...s, ...l.map((x) => x.quiz_id)]));
      }
    }
    loadingRef.current = false;
  }, [items.length]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const el = sentinel.current; if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) load(); }, { rootMargin: "200% 0px" });
    io.observe(el); return () => io.disconnect();
  }, [load, items.length]);

  function onScroll() {
    const el = feedRef.current; if (!el) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== lastIdx.current) { lastIdx.current = idx; play("scroll"); }
  }

  async function answer(card: Card, answerId: string) {
    if (busyCard || results[card.key]) return;
    const question = card.quiz_questions[0];
    setBusyCard(card.key);
    setCardError((e) => ({ ...e, [card.key]: "" }));
    const { data: attempt, error: e1 } = await supabase.rpc("start_attempt", { p_quiz_id: card.id });
    if (e1) { setCardError((e) => ({ ...e, [card.key]: e1.message })); setBusyCard(null); return; }
    const { data, error: e2 } = await supabase.rpc("answer_question", { p_attempt_id: attempt, p_question_id: question.id, p_answer_id: answerId });
    if (e2) { setCardError((e) => ({ ...e, [card.key]: e2.message })); setBusyCard(null); return; }
    const r = data as { is_correct: boolean; correct_answer_id: string };
    setResults((s) => ({ ...s, [card.key]: { picked: answerId, correct: r.correct_answer_id, ok: r.is_correct } }));
    play(r.is_correct ? "correct" : "wrong");
    setBusyCard(null);
    setTimeout(() => router.push(`/quiz/${card.id}?attempt=${attempt}`), 1100);
  }

  async function toggleLike(id: string) {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const has = liked.has(id);
    if (!has) play("like");
    setLiked((s) => { const n = new Set(s); if (has) n.delete(id); else n.add(id); return n; });
    setItems((arr) => arr.map((q) => q.id === id ? { ...q, like_count: q.like_count + (has ? -1 : 1) } : q));
    const { error } = has ? await supabase.from("likes").delete().match({ quiz_id: id, user_id: user.id }) : await supabase.from("likes").insert({ quiz_id: id, user_id: user.id });
    if (error) {
      setLiked((s) => { const n = new Set(s); if (has) n.add(id); else n.delete(id); return n; });
      setItems((arr) => arr.map((q) => q.id === id ? { ...q, like_count: q.like_count + (has ? 1 : -1) } : q));
    }
  }

  async function share(q: Card) {
    const url = `${location.origin}/quiz/${q.id}`;
    try { if (navigator.share) await navigator.share({ title: q.title, text: "Relève le défi sur QuizzBook !", url }); else { await navigator.clipboard.writeText(url); await alertDialog("Lien copié !"); } } catch { /* partage annulé */ }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-1 px-3">
        <Logo size={30} />
        <h1 className="ml-1 min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight">QuizzBook</h1>
        <InstallButton />
        <Link href="/u" className="icon-btn" aria-label="Trouver des joueurs"><Search size={21} /></Link>
        <button onClick={() => { const m = !muted; setMuted(m); setMutedState(m); }} className="icon-btn" aria-label={muted ? "Activer le son" : "Couper le son"}>
          {muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
        </button>
      </header>
      <div className="shrink-0" style={{ borderBottom: "1px solid var(--line)" }}><StoriesRail /></div>

      {empty ? (
        <EmptyState icon={<Brain size={30} />} title="Aucun quiz pour l'instant" text="Sois le premier à publier un quiz !">
          <Link href="/create" className="btn btn-brand">Créer un quiz</Link>
        </EmptyState>
      ) : (
        <div ref={feedRef} onScroll={onScroll} className="feed relative min-h-0 flex-1">
          {!items.length && !error && <div className="flex h-full"><Loading /></div>}
          {items.map((q) => {
            const question = q.quiz_questions[0];
            const res = results[q.key];
            const answers = [...question.quiz_answers].sort((a, b) => a.position - b.position);
            const isLiked = liked.has(q.id);
            return (
              <section key={q.key} className="flex min-h-full flex-col px-4 pt-3" style={{ borderBottom: "8px solid var(--card)" }}>
                <Link href={`/u/${q.creator_id}`} className="flex items-center gap-2.5">
                  <Avatar name={q.profiles?.username ?? "?"} url={q.profiles?.avatar_url} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold leading-tight">{q.profiles?.username ?? "Anonyme"}</span>
                    <span className="block truncate text-xs" style={{ color: "var(--mute)" }}>{q.title}</span>
                  </span>
                </Link>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="chip chip-brand">{q.category}</span>
                  <span className="chip capitalize">{q.difficulty}</span>
                  <span className="chip">{q.question_count} question{q.question_count > 1 ? "s" : ""}</span>
                  <span className="chip">{q.play_count} participation{q.play_count > 1 ? "s" : ""}</span>
                </div>

                <div className="flex flex-1 flex-col justify-center gap-3 py-3">
                  <h2 className="break-words text-[21px] font-extrabold leading-snug">{question.text}</h2>
                  <div className="flex flex-col gap-2">
                    {answers.map((a) => {
                      const right = !!res && a.id === res.correct;
                      const wrong = !!res && !right && a.id === res.picked;
                      return (
                        <button key={a.id} onClick={() => answer(q, a.id)} disabled={!!res || busyCard === q.key}
                          className={`flex min-h-12 items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-left font-semibold transition active:scale-[.98] disabled:cursor-default ${wrong ? "shake" : ""}`}
                          style={{ background: right ? "var(--ok-soft)" : wrong ? "var(--bad-soft)" : "var(--card)", border: `1.5px solid ${right ? "var(--ok)" : wrong ? "var(--bad)" : "var(--line)"}` }}>
                          <span className="min-w-0 break-words">{a.text}</span>
                          {right && <Check size={18} className="shrink-0" style={{ color: "var(--ok)" }} />}
                          {wrong && <X size={18} className="shrink-0" style={{ color: "var(--bad)" }} />}
                        </button>
                      );
                    })}
                  </div>
                  {cardError[q.key] && <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{cardError[q.key]}</p>}
                  {res && <p className="pop text-sm font-bold" style={{ color: res.ok ? "var(--ok)" : "var(--bad)" }}>{res.ok ? "Bonne réponse ! On continue…" : "Raté ! On continue…"}</p>}
                </div>

                <div className="flex items-center gap-1 py-1.5" style={{ borderTop: "1px solid var(--line)" }}>
                  <button onClick={() => toggleLike(q.id)} className="btn !px-2 text-sm" aria-label="J'aime" aria-pressed={isLiked} style={{ color: isLiked ? "var(--bad)" : "var(--ink)" }}>
                    <Heart size={20} fill={isLiked ? "currentColor" : "none"} />{q.like_count}
                  </button>
                  <button onClick={() => share(q)} className="btn !px-2 text-sm"><Share2 size={20} />Partager</button>
                  <Link href={`/defis?quiz=${q.id}`} className="btn ml-auto text-sm" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Trophy size={18} />Défier</Link>
                </div>
              </section>
            );
          })}
          <div ref={sentinel} className="h-px" />
          {error && <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center"><p className="text-sm">{error}</p><button className="btn btn-ghost" onClick={load}>Réessayer</button></div>}
        </div>
      )}
    </div>
  );
}
