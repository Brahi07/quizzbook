"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Brain, Check, Heart, Search, Send, Share2, Trophy, Volume2, VolumeX, X, Flag, Loader2 } from "lucide-react";
import { reportContent } from "@/lib/report";
import { supabase } from "@/lib/supabase/client";
import { rpcRetry } from "@/lib/rpc";
import type { FeedQuiz } from "@/lib/types";
import { isMuted, loadSounds, play, setMuted } from "@/lib/sounds";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getUid } from "@/lib/session";
import { preloadImage, publicBgUrl } from "@/lib/media";
import { VALID, answerStyle, rightBadge, themeStyle, wrongBadge } from "@/lib/quiz-themes";
import { useLive } from "@/lib/live";
import { useAuth } from "@/lib/auth-state";
import { AuthPrompt } from "@/components/GuestGate";
import StoriesRail from "@/components/StoriesRail";
import InstallButton from "@/components/InstallButton";
import ShareToChat from "@/components/ShareToChat";
import { alertDialog } from "@/components/ui/Dialog";
import { Avatar, EmptyState, Loading, Logo } from "@/components/ui";

const PAGE = 8;
const COLS = "id,title,description,category,difficulty,question_count,play_count,like_count,comment_count,published_at,creator_id,bg_image_path,theme,profiles:creator_id(username,avatar_url,qb_id),quiz_questions(id,position,text,quiz_answers(id,position,text))";

type Card = FeedQuiz & { key: string };
type Result = { picked: string; correct: string; ok: boolean };

export default function Feed() {
  const router = useRouter();
  const { notifs } = useLive();
  const { loggedIn } = useAuth();
  const guestRef = useRef(!loggedIn);
  guestRef.current = !loggedIn;
  const [prompt, setPrompt] = useState<string | null>(null);
  const [items, setItems] = useState<Card[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [pendingAnswer, setPendingAnswer] = useState<string | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [empty, setEmpty] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [sharing, setSharing] = useState<Card | null>(null);
  const loadingRef = useRef(false);
  const doneRef = useRef(false);
  const epoch = useRef(0);
  const cursor = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastIdx = useRef(0);
  const itemsRef = useRef<Card[]>([]);
  itemsRef.current = items;

  useEffect(() => { loadSounds(); setMutedState(isMuted()); }, []);

  // Affichage instantané : on montre le dernier fil connu pendant que le réseau actualise.
  useEffect(() => {
    const cached = cacheGet<FeedQuiz[]>("feed:v2");
    if (cached?.length && !itemsRef.current.length) {
      setItems(cached.map((r) => ({ ...r, key: `${r.id}-c` })));
      cached.slice(0, 3).forEach((r) => preloadImage(publicBgUrl(r.bg_image_path)));
    }
  }, []);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true; setError("");
    // Fil sans fin : quand on arrive au bout, on repart du début plutôt que d'afficher un écran de fin.
    if (doneRef.current) { doneRef.current = false; cursor.current = null; epoch.current += 1; }
    // Remplace le fil mis en cache au premier chargement ; ensuite (fil sans fin) on ajoute à la suite.
    const first = !cursor.current && (itemsRef.current.length === 0 || itemsRef.current[0].key.endsWith("-c"));
    let q = supabase.from("quizzes").select(COLS).eq("status", "published").eq("quiz_questions.position", 1)
      .order("published_at", { ascending: false }).limit(PAGE);
    if (cursor.current) q = q.lt("published_at", cursor.current);
    const { data, error } = await q.returns<FeedQuiz[]>();
    if (error) { if (!itemsRef.current.length) setError("Impossible de charger les quiz. Vérifie ta connexion."); }
    else {
      const rows = data.filter((d) => d.quiz_questions?.[0]?.quiz_answers?.length);
      if (data.length < PAGE) doneRef.current = true;
      if (data.length) cursor.current = data[data.length - 1].published_at;
      if (!rows.length && !itemsRef.current.length && data.length === 0) setEmpty(true);
      if (rows.length) {
        const ep = epoch.current;
        rows.forEach((r) => preloadImage(publicBgUrl(r.bg_image_path)));
        if (first) { cacheSet("feed:v2", rows); setItems(rows.map((r) => ({ ...r, key: `${r.id}-${ep}` }))); }
        else setItems((prev) => [...prev, ...rows.map((r) => ({ ...r, key: `${r.id}-${ep}` }))]);
        const { data: l } = guestRef.current ? { data: null } : await supabase.from("likes").select("quiz_id").in("quiz_id", rows.map((d) => d.id));
        if (l) setLiked((s) => new Set([...s, ...l.map((x) => x.quiz_id)]));
      }
    }
    loadingRef.current = false;
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const el = sentinel.current; if (!el) return;
    // On charge la page suivante bien avant d'arriver en bas, pour que le fil ne s'arrête jamais.
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) load(); }, { rootMargin: "300% 0px" });
    io.observe(el); return () => io.disconnect();
  }, [load, items.length]);

  function onScroll() {
    const el = feedRef.current; if (!el) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx === lastIdx.current) return;
    lastIdx.current = idx; play("scroll");
    // Préparation des prochaines cartes : images de fond et page de jeu.
    const arr = itemsRef.current;
    for (let k = idx + 1; k <= idx + 3 && k < arr.length; k++) preloadImage(publicBgUrl(arr[k].bg_image_path));
    if (arr[idx]) router.prefetch(`/quiz/${arr[idx].id}`);
  }

  async function answer(card: Card, answerId: string) {
    if (busyCard || results[card.key]) return;
    const question = card.quiz_questions[0];
    setBusyCard(card.key); setPendingAnswer(answerId);
    setCardError((e) => ({ ...e, [card.key]: "" }));
    if (guestRef.current) {
      // Visiteur : correction sans compte ni enregistrement ; la suite du quiz s'ouvre ensuite sans compte.
      const { data, error } = await rpcRetry("guest_answer", { p_quiz: card.id, p_question: question.id, p_answer: answerId });
      if (error) { setCardError((e) => ({ ...e, [card.key]: error.message })); setBusyCard(null); return; }
      const g = data as { is_correct: boolean; correct_answer_id: string };
      setResults((s) => ({ ...s, [card.key]: { picked: answerId, correct: g.correct_answer_id, ok: g.is_correct } }));
      play(g.is_correct ? "correct" : "wrong");
      setBusyCard(null);
      setTimeout(() => router.push(`/quiz/${card.id}?first=${answerId}`), 900);
      return;
    }
    // Une seule requête : démarrage de la tentative + réponse verrouillée.
    const { data, error } = await rpcRetry("answer_first_question", { p_quiz: card.id, p_question: question.id, p_answer: answerId });
    if (error) { setCardError((e) => ({ ...e, [card.key]: error.message })); setBusyCard(null); return; }
    const r = data as { is_correct: boolean; correct_answer_id: string; attempt_id: string };
    setResults((s) => ({ ...s, [card.key]: { picked: answerId, correct: r.correct_answer_id, ok: r.is_correct } }));
    play(r.is_correct ? "correct" : "wrong");
    setBusyCard(null);
    setTimeout(() => router.push(`/quiz/${card.id}?attempt=${r.attempt_id}`), 900);
  }

  async function toggleLike(id: string) {
    const uid = await getUid(); if (!uid) { setPrompt("aimer un quiz"); return; }
    const has = liked.has(id);
    if (!has) play("like");
    setLiked((s) => { const n = new Set(s); if (has) n.delete(id); else n.add(id); return n; });
    setItems((arr) => arr.map((q) => q.id === id ? { ...q, like_count: q.like_count + (has ? -1 : 1) } : q));
    const { error } = has ? await supabase.from("likes").delete().match({ quiz_id: id, user_id: uid }) : await supabase.from("likes").insert({ quiz_id: id, user_id: uid });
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
        {!loggedIn && <Link href="/login" className="btn btn-ghost !min-h-9 !px-3 !py-1.5 !text-sm">Se connecter</Link>}
        {loggedIn && <Link href="/notifications" className="icon-btn relative" aria-label={notifs > 0 ? `Notifications, ${notifs} non vue${notifs > 1 ? "s" : ""}` : "Notifications"}>
          <Bell size={21} />
          {notifs > 0 && <span className="absolute right-0 top-0 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold leading-4" style={{ background: "var(--bad)", color: "var(--bg)" }}>{notifs > 99 ? "99+" : notifs}</span>}
        </Link>}
        {loggedIn && <Link href="/u" className="icon-btn" aria-label="Trouver des joueurs"><Search size={21} /></Link>}
        <button onClick={() => { const m = !muted; setMuted(m); setMutedState(m); }} className="icon-btn" aria-label={muted ? "Activer le son" : "Couper le son"}>
          {muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
        </button>
      </header>
      {loggedIn && <div className="shrink-0" style={{ borderBottom: "1px solid var(--line)" }}><StoriesRail /></div>}

      {empty ? (
        <EmptyState icon={<Brain size={30} />} title="Aucun quiz pour l'instant" text="Sois le premier à publier un quiz !">
          <Link href="/create" className="btn btn-brand">Créer un quiz</Link>
        </EmptyState>
      ) : (
        <div ref={feedRef} onScroll={onScroll} className="feed relative min-h-0 flex-1">
          {!items.length && !error && <div className="flex h-full"><Loading /></div>}
          {items.map((q, idx) => {
            const question = q.quiz_questions[0];
            const res = results[q.key];
            const answers = [...question.quiz_answers].sort((a, b) => a.position - b.position);
            const isLiked = liked.has(q.id);
            const bg = publicBgUrl(q.bg_image_path);
            const th = bg ? undefined : themeStyle(q.theme);
            const over = !!bg || !!th;
            const mute = bg ? "rgba(255,255,255,.8)" : "var(--mute)";
            const sep = "8px solid rgba(127,127,127,.18)";
            return (
              <section key={q.key} className="relative flex min-h-full flex-col overflow-hidden px-4 pt-3" style={bg ? { borderBottom: sep, color: "#fff" } : { ...th, borderBottom: sep }}>
                {bg && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" loading={idx < 3 ? "eager" : "lazy"} decoding="async" />
                    <div className="absolute inset-0" style={{ background: "linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.65))" }} />
                  </>
                )}
                <div className="relative flex min-h-0 flex-1 flex-col">
                  <Link href={`/u/${q.creator_id}`} className="flex items-center gap-2.5">
                    <Avatar name={q.profiles?.username ?? "?"} url={q.profiles?.avatar_url} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold leading-tight">{q.profiles?.username ?? "Anonyme"}</span>
                      <span className="block truncate text-xs" style={{ color: mute }}>{q.title}</span>
                    </span>
                  </Link>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <span className="chip chip-brand">{q.category}</span>
                    <span className="chip capitalize">{q.difficulty}</span>
                    <span className="chip">{q.question_count} question{q.question_count > 1 ? "s" : ""}</span>
                    <span className="chip">{q.play_count} participation{q.play_count > 1 ? "s" : ""}</span>
                  </div>

                  <div className="flex flex-1 flex-col justify-center gap-3 py-3">
                    <h2 className="break-words text-[21px] font-extrabold leading-snug" style={bg ? { textShadow: "0 1px 8px rgba(0,0,0,.6)" } : undefined}>{question.text}</h2>
                    <div className="flex flex-col gap-2">
                      {answers.map((a) => {
                        const right = !!res && a.id === res.correct;
                        const wrong = !!res && !right && a.id === res.picked;
                        return (
                          <button key={a.id} onClick={() => answer(q, a.id)} disabled={!!res || busyCard === q.key}
                            className={`flex min-h-12 items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-left font-semibold transition active:scale-[.98] disabled:cursor-default ${wrong ? "shake" : ""}`}
                            style={answerStyle(over, right ? "right" : wrong ? "wrong" : !res && busyCard === q.key && pendingAnswer === a.id ? "picked" : "idle")}>
                            <span className="min-w-0 break-words">{a.text}</span>
                            {!res && busyCard === q.key && pendingAnswer === a.id && <Loader2 size={18} className="shrink-0 animate-spin" />}
                            {right && <Check size={18} className="shrink-0" style={{ color: rightBadge(over) }} />}
                            {wrong && <X size={18} className="shrink-0" style={{ color: wrongBadge(over) }} />}
                          </button>
                        );
                      })}
                    </div>
                    {cardError[q.key] && <p className="rounded-lg px-2 py-1 text-sm font-semibold" style={{ color: over ? VALID.wrongInk : "var(--bad)", background: over ? "rgba(255,255,255,.95)" : undefined }}>{cardError[q.key]}</p>}
                    {res && <p className="pop w-fit rounded-lg px-2 py-1 text-sm font-bold" style={over ? { background: res.ok ? VALID.rightBg : VALID.wrongBg, color: res.ok ? VALID.rightInk : VALID.wrongInk } : { color: res.ok ? "var(--ok)" : "var(--bad)" }}>{res.ok ? "Bonne réponse ! On continue…" : "Raté ! On continue…"}</p>}
                  </div>

                  <div className="flex items-center gap-1 py-1.5" style={{ borderTop: `1px solid ${bg ? "rgba(255,255,255,.3)" : "var(--line)"}` }}>
                    <button onClick={() => toggleLike(q.id)} className="btn !px-2 text-sm" aria-label="J'aime" aria-pressed={isLiked} style={{ color: isLiked ? "var(--bad)" : "inherit" }}>
                      <Heart size={20} fill={isLiked ? "currentColor" : "none"} />{q.like_count}
                    </button>
                    <button onClick={() => share(q)} className="btn !px-2 text-sm" aria-label="Partager"><Share2 size={20} /></button>
                    <button onClick={() => (loggedIn ? reportContent("quiz", q.id) : setPrompt("signaler un quiz"))} className="btn !px-2 text-sm" aria-label="Signaler ce quiz"><Flag size={18} /></button>
                    <button onClick={() => (loggedIn ? setSharing(q) : setPrompt("envoyer un quiz dans une discussion"))} className="btn !px-2 text-sm" aria-label="Envoyer dans un chat"><Send size={20} /></button>
                    <Link href={`/defis/new?quiz=${q.id}`} onClick={(e) => { if (!loggedIn) { e.preventDefault(); setPrompt("lancer un défi"); } }} className="btn ml-auto text-sm" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Trophy size={18} />Défier</Link>
                  </div>
                </div>
              </section>
            );
          })}
          <div ref={sentinel} className="h-px" />
          {error && <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center"><p className="text-sm">{error}</p><button className="btn btn-ghost" onClick={load}>Réessayer</button></div>}
        </div>
      )}
      {prompt && <AuthPrompt action={prompt} onClose={() => setPrompt(null)} />}
      {sharing && <ShareToChat kind="quiz" id={sharing.id} title={sharing.title} onClose={() => setSharing(null)} />}
    </div>
  );
}
