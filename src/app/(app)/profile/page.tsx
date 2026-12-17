"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type Profile = { id: string; username: string; qb_id: string; bio: string | null };
type MyQuiz = { id: string; title: string; status: string; play_count: number; like_count: number };
type Rec = { quiz_id: string; best_score: number; best_pct: number; attempts: number; quizzes: { title: string } | null };

export default function ProfilePage() {
  const router = useRouter();
  const [p, setP] = useState<Profile | null>(null);
  const [quizzes, setQuizzes] = useState<MyQuiz[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [followers, setFollowers] = useState(0); const [following, setFollowing] = useState(0);
  const [tab, setTab] = useState<"quiz" | "records">("quiz");
  const [editing, setEditing] = useState(false); const [name, setName] = useState(""); const [bio, setBio] = useState("");
  const [msg, setMsg] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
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
  useEffect(() => { load(); supabase.rpc("is_admin").then(({ data }) => setIsAdmin(!!data)); }, []);

  async function saveProfile() {
    if (!p) return;
    const { error } = await supabase.from("profiles").update({ username: name.trim(), bio: bio.trim() }).eq("id", p.id);
    if (error) setMsg(error.message); else { setEditing(false); setMsg(""); load(); }
  }
  async function changePassword() {
    const pw = prompt("Nouveau mot de passe (6 caractères min.)"); if (!pw) return;
    const { error } = await supabase.auth.updateUser({ password: pw });
    setMsg(error ? error.message : "Mot de passe modifié.");
  }
  async function logout() { await supabase.auth.signOut(); router.replace("/login"); router.refresh(); }

  if (!p) return <div className="grid flex-1 place-items-center" style={{ color: "var(--mute)" }}>Chargement…</div>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5">
      <div className="pop flex items-center gap-4">
        <div className="grid h-20 w-20 place-items-center rounded-full text-3xl font-black" style={{ background: "var(--brand)" }}>{p.username[0].toUpperCase()}</div>
        <div><h1 className="text-xl font-black">{p.username}</h1><p className="text-sm" style={{ color: "var(--accent)" }}>{p.qb_id}</p></div>
      </div>
      {p.bio && !editing && <p className="mt-3 text-sm" style={{ color: "var(--mute)" }}>{p.bio}</p>}
      <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
        {[[followers, "abonnés"], [following, "abonnements"], [quizzes.filter((q) => q.status === "published").length, "quiz"], [recs.length, "records"]].map(([n, l]) => (
          <div key={l as string} className="rounded-xl py-2" style={{ background: "var(--card)" }}><b className="block text-lg">{n}</b>{l}</div>
        ))}
      </div>
      {editing ? (
        <div className="mt-4 flex flex-col gap-2">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
          <textarea className="field" rows={2} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} placeholder="Ta bio" />
          <div className="flex gap-2"><button className="btn btn-ghost flex-1" onClick={() => setEditing(false)}>Annuler</button><button className="btn btn-brand flex-1" onClick={saveProfile}>Enregistrer</button></div>
        </div>
      ) : <div className="mt-4 flex gap-2"><button className="btn btn-ghost flex-1" onClick={() => setEditing(true)}>Modifier le profil</button><button className="btn btn-ghost flex-1" onClick={changePassword}>Mot de passe</button></div>}
      {msg && <p className="mt-2 text-sm" style={{ color: "var(--accent)" }}>{msg}</p>}

      <div className="mt-6 flex gap-2">
        {(["quiz", "records"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className="btn flex-1" style={{ background: tab === t ? "var(--brand)" : "var(--card)" }}>{t === "quiz" ? "Mes quiz" : "Records"}</button>)}
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {tab === "quiz" && (quizzes.length ? quizzes.map((q) => (
          <Link key={q.id} href={`/quiz/${q.id}`} className="rounded-xl p-3" style={{ background: "var(--card)" }}>
            <b>{q.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>{q.status === "draft" ? "Brouillon" : `${q.play_count} parties · ${q.like_count} ♥`}</p>
          </Link>)) : <p className="py-6 text-center text-sm" style={{ color: "var(--mute)" }}>Aucun quiz pour l&apos;instant.</p>)}
        {tab === "records" && (recs.length ? recs.map((r) => (
          <Link key={r.quiz_id} href={`/quiz/${r.quiz_id}`} className="rounded-xl p-3" style={{ background: "var(--card)" }}>
            <b>{r.quizzes?.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>Record : {r.best_pct}% · {r.attempts} tentative{r.attempts > 1 ? "s" : ""}</p>
          </Link>)) : <p className="py-6 text-center text-sm" style={{ color: "var(--mute)" }}>Joue un quiz pour établir ton premier record.</p>)}
      </div>
      <div className="mt-6 flex flex-col gap-2">
        <Link href="/u" className="btn btn-ghost">Trouver des joueurs</Link>
        <Link href="/status/new" className="btn btn-ghost">Publier un statut</Link>
        {isAdmin && <Link href="/admin" className="btn btn-ghost" style={{ borderColor: "var(--accent)" }}>Espace admin (sons)</Link>}
      </div>
      <button className="btn btn-ghost mt-3 w-full" onClick={logout}>Se déconnecter</button>
    </div>
  );
}
