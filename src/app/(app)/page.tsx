"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Heart, Share2, Swords, Play } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { FeedQuiz } from "@/lib/types";

const PAGE = 8;
const COLS = "id,title,description,category,difficulty,question_count,play_count,like_count,comment_count,published_at,creator_id,profiles:creator_id(username,avatar_url,qb_id)";
const GRADS = ["from-violet-700 to-fuchsia-600", "from-indigo-700 to-sky-600", "from-rose-700 to-orange-500", "from-emerald-700 to-teal-500", "from-amber-600 to-red-600"];

export default function Feed() {
  const [items, setItems] = useState<FeedQuiz[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const cursor = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (loading || done) return;
    setLoading(true); setError("");
    let q = supabase.from("quizzes").select(COLS).eq("status", "published").order("published_at", { ascending: false }).limit(PAGE);
    if (cursor.current) q = q.lt("published_at", cursor.current);
    const { data, error } = await q.returns<FeedQuiz[]>();
    if (error) setError("Impossible de charger les quiz. Vérifie ta connexion.");
    else {
      if (data.length < PAGE) setDone(true);
      if (data.length) {
        cursor.current = data[data.length - 1].published_at;
        setItems((prev) => [...prev, ...data.filter((d) => !prev.some((p) => p.id === d.id))]);
        const { data: l } = await supabase.from("likes").select("quiz_id").in("quiz_id", data.map((d) => d.id));
        if (l) setLiked((s) => new Set([...s, ...l.map((x) => x.quiz_id)]));
      }
    }
    setLoading(false);
  }, [loading, done]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const el = sentinel.current; if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && load(), { rootMargin: "100% 0px" });
    io.observe(el); return () => io.disconnect();
  }, [load, items.length]);

  async function toggleLike(id: string) {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const has = liked.has(id);
    setLiked((s) => { const n = new Set(s); if (has) n.delete(id); else n.add(id); return n; });
    setItems((arr) => arr.map((q) => q.id === id ? { ...q, like_count: q.like_count + (has ? -1 : 1) } : q));
    const { error } = has ? await supabase.from("likes").delete().match({ quiz_id: id, user_id: user.id }) : await supabase.from("likes").insert({ quiz_id: id, user_id: user.id });
    if (error) { setLiked((s) => { const n = new Set(s); if (has) n.add(id); else n.delete(id); return n; }); }
  }

  async function share(q: FeedQuiz) {
    const url = `${location.origin}/quiz/${q.id}`;
    try { if (navigator.share) await navigator.share({ title: q.title, text: "Relève le défi sur QuizzBook !", url }); else { await navigator.clipboard.writeText(url); alert("Lien copié !"); } } catch {}
  }

  if (!items.length && !loading && !error) return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center pop">
      <div className="text-5xl">🧠</div>
      <h2 className="text-xl font-bold">Aucun quiz pour l&apos;instant</h2>
      <p style={{ color: "var(--mute)" }}>Sois le premier à publier un quiz !</p>
      <Link href="/create" className="btn btn-brand">Créer un quiz</Link>
    </div>
  );

  return (
    <div className="feed min-h-0 flex-1">
      {items.map((q, i) => (
        <section key={q.id} className={`relative flex h-full flex-col justify-between bg-gradient-to-br p-5 ${GRADS[i % GRADS.length]}`}>
          <div className="flex items-center gap-2 pt-2">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-black/30 font-bold">{(q.profiles?.username ?? "?")[0].toUpperCase()}</div>
            <div><p className="font-semibold leading-tight">{q.profiles?.username ?? "Anonyme"}</p><p className="text-xs opacity-70">{q.profiles?.qb_id}</p></div>
          </div>
          <div className="pop">
            <div className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-black/30 px-3 py-1">{q.category}</span>
              <span className="rounded-full bg-black/30 px-3 py-1">{q.difficulty}</span>
              <span className="rounded-full bg-black/30 px-3 py-1">{q.question_count} questions</span>
            </div>
            <h2 className="text-3xl font-black leading-tight">{q.title}</h2>
            {q.description && <p className="mt-2 opacity-90">{q.description}</p>}
            <p className="mt-3 text-sm opacity-80">{q.play_count} participation{q.play_count > 1 ? "s" : ""}</p>
            <Link href={`/quiz/${q.id}`} className="btn mt-4 w-full bg-white text-black"><Play size={18} /> Commencer</Link>
          </div>
          <div className="absolute bottom-40 right-3 flex flex-col items-center gap-5">
            <button onClick={() => toggleLike(q.id)} className="flex flex-col items-center text-xs" aria-label="J'aime">
              <Heart size={32} fill={liked.has(q.id) ? "#fff" : "none"} /> {q.like_count}
            </button>
            <button onClick={() => share(q)} className="flex flex-col items-center text-xs" aria-label="Partager"><Share2 size={30} />Partager</button>
            <Link href={`/defis?quiz=${q.id}`} className="flex flex-col items-center text-xs" aria-label="Défier"><Swords size={30} />Défier</Link>
          </div>
        </section>
      ))}
      <div ref={sentinel} className="grid h-full place-items-center text-sm" style={{ color: "var(--mute)" }}>
        {error ? <button className="btn btn-ghost" onClick={load}>Réessayer</button> : done ? "Tu as tout vu 🎉" : "Chargement…"}
      </div>
    </div>
  );
}
