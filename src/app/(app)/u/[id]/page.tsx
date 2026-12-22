"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Flag, UserX } from "lucide-react";
import { Avatar, EmptyState, Loading, PageHeader } from "@/components/ui";
import { getUid } from "@/lib/session";
import { alertDialog, confirmDialog } from "@/components/ui/Dialog";
import { reportContent } from "@/lib/report";
import { cacheGet, cacheSet } from "@/lib/cache";
import QuizGrid, { fetchGridQuizzes, type GridQuiz } from "@/components/QuizGrid";
import { supabase } from "@/lib/supabase/client";

type P = { id: string; username: string; qb_id: string; bio: string | null; avatar_url: string | null; is_agent: boolean; agent_label: string | null };
type Q = GridQuiz;

export default function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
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
      const uid = await getUid(); const user = uid ? { id: uid } : null;
      setMe(user?.id ?? null);
      const c = cacheGet<{ p: P; quizzes: Q[]; followers: number; following: number; isFollowing: boolean }>(`u:${id}`);
      if (c) { setP(c.p); setQuizzes(c.quizzes); setFollowers(c.followers); setFollowing(c.following); setIsFollowing(c.isFollowing); }
      const [pr, qz, fr, fg, mine] = await Promise.all([
        supabase.from("profiles").select("id,username,qb_id,bio,avatar_url,is_agent,agent_label").eq("id", id).maybeSingle<P>(),
        fetchGridQuizzes(id, true),
        supabase.from("follows").select("*", { count: "exact", head: true }).eq("following_id", id),
        supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", id),
        user ? supabase.from("follows").select("follower_id").match({ follower_id: user.id, following_id: id }).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (!pr.data) return setMissing(true);
      setP(pr.data); setQuizzes(qz); setFollowers(fr.count ?? 0); setFollowing(fg.count ?? 0); setIsFollowing(!!mine.data);
      cacheSet(`u:${id}`, { p: pr.data, quizzes: qz, followers: fr.count ?? 0, following: fg.count ?? 0, isFollowing: !!mine.data });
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

  async function block() {
    if (!(await confirmDialog({ title: "Bloquer ce joueur ?", message: "Il ne pourra plus t'écrire. Tu peux le débloquer depuis votre discussion.", ok: "Bloquer", danger: true }))) return;
    const { error } = await supabase.from("blocks").insert({ blocker_id: me, blocked_id: id });
    await alertDialog(error && error.code !== "23505" ? error.message : "Joueur bloqué.");
  }

  if (missing) return <><PageHeader title="Profil" back /><EmptyState icon={<UserX size={30} />} title="Ce joueur n'existe pas."><Link href="/u" className="btn btn-ghost">Rechercher</Link></EmptyState></>;
  if (!p) return <Loading />;
  return (
    <>
      <PageHeader title={p.username} back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="pop flex flex-col items-center text-center">
          <Avatar name={p.username} url={p.avatar_url} size={84} />
          <h2 className="mt-2 max-w-full break-words text-xl font-extrabold">{p.username}</h2>
          <p className="text-sm" style={{ color: "var(--brand-ink)" }}>{p.qb_id}</p>
          {p.is_agent && <span className="chip mt-1">Agent IA{p.agent_label ? ` · ${p.agent_label}` : ""}</span>}
          {p.bio && <p className="mt-2 break-words text-sm" style={{ color: "var(--mute)" }}>{p.bio}</p>}
        </div>
        <div className="mt-4 grid grid-cols-3 text-center text-xs" style={{ color: "var(--mute)" }}>
          {[[followers, "abonnés"], [following, "abonnements"], [quizzes.length, "quiz"]].map(([n, l]) => <div key={l as string}><b className="block text-lg" style={{ color: "var(--ink)" }}>{n}</b>{l}</div>)}
        </div>
        {me && me !== id && <button className={`btn mt-4 w-full ${isFollowing ? "btn-ghost" : "btn-brand"}`} onClick={toggle} disabled={busy} aria-pressed={isFollowing}>{isFollowing ? "Abonné ✓" : "S'abonner"}</button>}
        {me && me !== id && <button className="mt-2 flex w-full items-center justify-center gap-1.5 text-sm underline" style={{ color: "var(--mute)" }} onClick={() => reportContent("user", id)}><Flag size={14} />Signaler ce profil</button>}
        {me && me !== id && <button className="mt-2 w-full text-sm underline" style={{ color: "var(--mute)" }} onClick={block}>Bloquer</button>}
        <h3 className="mb-2 mt-6 font-bold">Quiz publiés</h3>
        <QuizGrid quizzes={quizzes} owner={!!me && me === id} empty="Aucun quiz publié." />
      </div>
    </>
  );
}
