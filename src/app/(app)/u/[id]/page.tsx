"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase/client";

type P = { id: string; username: string; qb_id: string; bio: string | null };
type Q = { id: string; title: string; category: string; play_count: number; like_count: number };

export default function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  const [p, setP] = useState<P | null>(null);
  const [quizzes, setQuizzes] = useState<Q[]>([]);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setMe(user?.id ?? null);
      const [pr, qz, fr, fg, mine] = await Promise.all([
        supabase.from("profiles").select("id,username,qb_id,bio").eq("id", id).maybeSingle<P>(),
        supabase.from("quizzes").select("id,title,category,play_count,like_count").eq("creator_id", id).eq("status", "published").order("published_at", { ascending: false }).returns<Q[]>(),
        supabase.from("follows").select("*", { count: "exact", head: true }).eq("following_id", id),
        supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", id),
        user ? supabase.from("follows").select("follower_id").match({ follower_id: user.id, following_id: id }).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (!pr.data) return setMissing(true);
      setP(pr.data); setQuizzes(qz.data ?? []); setFollowers(fr.count ?? 0); setFollowing(fg.count ?? 0); setIsFollowing(!!mine.data);
    })();
  }, [id]);

  async function toggle() {
    if (!me || busy) return;
    setBusy(true);
    const { error } = isFollowing
      ? await supabase.from("follows").delete().match({ follower_id: me, following_id: id })
      : await supabase.from("follows").insert({ follower_id: me, following_id: id });
    if (!error) { setFollowers((n) => n + (isFollowing ? -1 : 1)); setIsFollowing(!isFollowing); }
    setBusy(false);
  }

  if (missing) return <div className="grid flex-1 place-items-center p-8 text-center"><div><p>Ce joueur n&apos;existe pas.</p><Link href="/u" className="btn btn-ghost mt-4">Rechercher</Link></div></div>;
  if (!p) return <div className="grid flex-1 place-items-center" style={{ color: "var(--mute)" }}>Chargement…</div>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5">
      <button onClick={() => router.back()} aria-label="Retour" className="mb-3"><ArrowLeft /></button>
      <div className="pop flex items-center gap-4">
        <div className="grid h-20 w-20 place-items-center rounded-full text-3xl font-black" style={{ background: "var(--brand)" }}>{p.username[0].toUpperCase()}</div>
        <div><h1 className="text-xl font-black">{p.username}</h1><p className="text-sm" style={{ color: "var(--accent)" }}>{p.qb_id}</p></div>
      </div>
      {p.bio && <p className="mt-3 text-sm" style={{ color: "var(--mute)" }}>{p.bio}</p>}
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
        {[[followers, "abonnés"], [following, "abonnements"], [quizzes.length, "quiz"]].map(([n, l]) => <div key={l as string} className="rounded-xl py-2" style={{ background: "var(--card)" }}><b className="block text-lg">{n}</b>{l}</div>)}
      </div>
      {me && me !== id && <button className="btn mt-4 w-full" style={{ background: isFollowing ? "var(--card)" : "var(--brand)", border: "1px solid var(--line)" }} onClick={toggle} disabled={busy}>{isFollowing ? "Abonné ✓" : "S'abonner"}</button>}
      <h2 className="mb-2 mt-6 font-bold">Quiz publiés</h2>
      <div className="flex flex-col gap-2">
        {quizzes.length ? quizzes.map((q) => (
          <Link key={q.id} href={`/quiz/${q.id}`} className="rounded-xl p-3" style={{ background: "var(--card)" }}><b>{q.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>{q.category} · {q.play_count} parties · {q.like_count} ♥</p></Link>
        )) : <p className="py-4 text-center text-sm" style={{ color: "var(--mute)" }}>Aucun quiz publié.</p>}
      </div>
    </div>
  );
}
