"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Pencil, Search, Settings } from "lucide-react";
import { Avatar, Loading, PageHeader } from "@/components/ui";
import { getUid } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";

type Profile = { id: string; username: string; qb_id: string; bio: string | null };
type MyQuiz = { id: string; title: string; status: string; play_count: number; like_count: number };
type Rec = { quiz_id: string; best_score: number; best_pct: number; attempts: number; quizzes: { title: string } | null };

export default function ProfilePage() {
  const [p, setP] = useState<Profile | null>(null);
  const [quizzes, setQuizzes] = useState<MyQuiz[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [followers, setFollowers] = useState(0); const [following, setFollowing] = useState(0);
  const [tab, setTab] = useState<"quiz" | "records">("quiz");
  const [editing, setEditing] = useState(false); const [name, setName] = useState(""); const [bio, setBio] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    const uid = await getUid(); if (!uid) return; const user = { id: uid };
    const [pr, qz, rc, fr, fg] = await Promise.all([
      supabase.from("profiles").select("id,username,qb_id,bio").eq("id", user.id).single<Profile>(),
      supabase.from("quizzes").select("id,title,status,play_count,like_count").eq("creator_id", user.id).order("created_at", { ascending: false }).returns<MyQuiz[]>(),
      supabase.from("personal_records").select("quiz_id,best_score,best_pct,attempts,quizzes(title)").eq("user_id", user.id).order("updated_at", { ascending: false }).returns<Rec[]>(),
      supabase.from("follows").select("*", { count: "exact", head: true }).eq("following_id", user.id),
      supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", user.id),
    ]);
    if (pr.data) { setP(pr.data); setName(pr.data.username); setBio(pr.data.bio ?? ""); }
    setQuizzes(qz.data ?? []); setRecs(rc.data ?? []); setFollowers(fr.count ?? 0); setFollowing(fg.count ?? 0);
  }
  useEffect(() => { load(); }, []);

  async function saveProfile() {
    if (!p) return;
    const { error } = await supabase.from("profiles").update({ username: name.trim(), bio: bio.trim() }).eq("id", p.id);
    if (error) setMsg(error.message); else { setEditing(false); setMsg(""); load(); }
  }

  if (!p) return <Loading />;
  const empty = (t: string) => <p className="py-8 text-center text-sm" style={{ color: "var(--mute)" }}>{t}</p>;
  return (
    <>
      <PageHeader title="Profil">
        <Link href="/u" className="icon-btn" aria-label="Trouver des joueurs"><Search size={21} /></Link>
        <Link href="/settings" className="icon-btn" aria-label="Paramètres"><Settings size={21} /></Link>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="pop flex flex-col items-center text-center">
          <Avatar name={p.username} size={84} />
          <h2 className="mt-2 max-w-full break-words text-xl font-extrabold">{p.username}</h2>
          <p className="text-sm" style={{ color: "var(--brand-ink)" }}>{p.qb_id}</p>
          {p.bio && !editing && <p className="mt-2 break-words text-sm" style={{ color: "var(--mute)" }}>{p.bio}</p>}
        </div>
        <div className="mt-4 grid grid-cols-4 text-center text-[11px]" style={{ color: "var(--mute)" }}>
          {[[followers, "abonnés"], [following, "abonnements"], [quizzes.filter((q) => q.status === "published").length, "quiz"], [recs.length, "records"]].map(([n, l]) => (
            <div key={l as string}><b className="block text-lg" style={{ color: "var(--ink)" }}>{n}</b>{l}</div>
          ))}
        </div>
        {editing ? (
          <div className="mt-4 flex flex-col gap-2">
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} aria-label="Pseudo" />
            <textarea className="field" rows={2} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} placeholder="Ta bio" />
            <div className="flex gap-2"><button className="btn btn-ghost flex-1" onClick={() => setEditing(false)}>Annuler</button><button className="btn btn-brand flex-1" onClick={saveProfile}>Enregistrer</button></div>
          </div>
        ) : <button className="btn btn-ghost mt-4 w-full" onClick={() => setEditing(true)}><Pencil size={17} />Modifier le profil</button>}
        {msg && <p className="mt-2 text-sm" style={{ color: "var(--bad)" }}>{msg}</p>}

        <div className="tabs mt-4" role="tablist">
          {(["quiz", "records"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className="tab">{t === "quiz" ? "Mes quiz" : "Records"}</button>)}
        </div>
        <div className="mt-3 flex flex-col gap-2">
          {tab === "quiz" && (quizzes.length ? quizzes.map((q) => (
            <Link key={q.id} href={`/quiz/${q.id}`} className="card !p-3">
              <b className="break-words">{q.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>{q.status === "draft" ? "Brouillon" : `${q.play_count} parties · ${q.like_count} ♥`}</p>
            </Link>)) : empty("Aucun quiz pour l'instant."))}
          {tab === "records" && (recs.length ? recs.map((r) => (
            <Link key={r.quiz_id} href={`/quiz/${r.quiz_id}`} className="card !p-3">
              <b className="break-words">{r.quizzes?.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>Record : {r.best_pct}% · {r.attempts} tentative{r.attempts > 1 ? "s" : ""}</p>
            </Link>)) : empty("Joue un quiz pour établir ton premier record."))}
        </div>
      </div>
    </>
  );
}
