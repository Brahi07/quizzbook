"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera, Pencil, Search, Settings, Trash2 } from "lucide-react";
import { Avatar, Loading, PageHeader } from "@/components/ui";
import { getUid } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image";
import { sniffBlob } from "@/lib/filecheck";
import { cacheGet, cacheSet } from "@/lib/cache";
import QuizGrid, { fetchGridQuizzes, type GridQuiz } from "@/components/QuizGrid";
import { confirmDialog } from "@/components/ui/Dialog";

type Profile = { id: string; username: string; qb_id: string; bio: string | null; avatar_url: string | null };
const AVATAR_MARK = "/storage/v1/object/public/avatars/";
type MyQuiz = GridQuiz & { status: string };
type Rec = { quiz_id: string; best_score: number; best_pct: number; attempts: number; quizzes: { title: string } | null };

export default function ProfilePage() {
  const [p, setP] = useState<Profile | null>(null);
  const [quizzes, setQuizzes] = useState<MyQuiz[]>([]);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [followers, setFollowers] = useState(0); const [following, setFollowing] = useState(0);
  const [tab, setTab] = useState<"quiz" | "records">("quiz");
  const [editing, setEditing] = useState(false); const [name, setName] = useState(""); const [bio, setBio] = useState("");
  const [msg, setMsg] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);

  async function load() {
    const uid = await getUid(); if (!uid) return; const user = { id: uid };
    const [pr, qz, rc, fr, fg] = await Promise.all([
      supabase.from("profiles").select("id,username,qb_id,bio,avatar_url").eq("id", user.id).single<Profile>(),
      fetchGridQuizzes(user.id, false) as Promise<MyQuiz[]>,
      supabase.from("personal_records").select("quiz_id,best_score,best_pct,attempts,quizzes(title)").eq("user_id", user.id).order("updated_at", { ascending: false }).returns<Rec[]>(),
      supabase.from("follows").select("*", { count: "exact", head: true }).eq("following_id", user.id),
      supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", user.id),
    ]);
    if (pr.data) { setP(pr.data); setName(pr.data.username); setBio(pr.data.bio ?? ""); }
    setQuizzes(qz); setRecs(rc.data ?? []); setFollowers(fr.count ?? 0); setFollowing(fg.count ?? 0);
    if (pr.data) cacheSet(`profile:${uid}`, { p: pr.data, quizzes: qz, recs: rc.data ?? [], followers: fr.count ?? 0, following: fg.count ?? 0 });
  }
  useEffect(() => {
    // Affichage immédiat de la dernière version connue, puis actualisation.
    getUid().then((uid) => {
      const c = uid ? cacheGet<{ p: Profile; quizzes: MyQuiz[]; recs: Rec[]; followers: number; following: number }>(`profile:${uid}`) : undefined;
      if (c) { setP((cur) => cur ?? c.p); setName(c.p.username); setBio(c.p.bio ?? ""); setQuizzes(c.quizzes); setRecs(c.recs); setFollowers(c.followers); setFollowing(c.following); }
    });
    load();
  }, []);

  async function saveProfile() {
    if (!p) return;
    const { error } = await supabase.from("profiles").update({ username: name.trim(), bio: bio.trim() }).eq("id", p.id);
    if (error) setMsg(error.message); else { setEditing(false); setMsg(""); load(); }
  }

  /** Chemin d'un ancien fichier dans notre bucket (les photos Google ou autres ne sont pas à nous). */
  const ownPath = (url: string | null) => (url && url.includes(AVATAR_MARK) ? decodeURIComponent(url.split(AVATAR_MARK)[1].split("?")[0]) : null);

  async function changePhoto(file: File | null) {
    if (!file || !p || photoBusy) return;
    setMsg(""); setPhotoBusy(true);
    try {
      if (!file.type.startsWith("image/") || file.type === "image/gif") throw new Error("Choisis une photo JPEG, PNG ou WebP.");
      const blob = await compressImage(file, 512, 0.85);
      const real = await sniffBlob(blob, "image");
      if (!real || real === "image/gif") throw new Error("Ce fichier n'est pas une vraie photo.");
      if (blob.size > 2 * 1024 * 1024) throw new Error("Photo trop lourde (2 Mo maximum).");
      const ext = real === "image/jpeg" ? "jpg" : real === "image/png" ? "png" : "webp";
      const path = `${p.id}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("avatars").upload(path, blob, { contentType: real, upsert: false, cacheControl: "31536000" });
      if (up.error) throw new Error(`Envoi impossible : ${up.error.message}`);
      const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", p.id);
      if (error) { await supabase.storage.from("avatars").remove([path]); throw new Error(error.message); }
      const old = ownPath(p.avatar_url);
      if (old) await supabase.storage.from("avatars").remove([old]);
      setP({ ...p, avatar_url: url }); load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Échec de l'envoi."); }
    setPhotoBusy(false);
  }

  async function removePhoto() {
    if (!p || !p.avatar_url || photoBusy) return;
    if (!(await confirmDialog({ title: "Retirer ta photo de profil ?", ok: "Retirer", danger: true }))) return;
    setPhotoBusy(true); setMsg("");
    const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", p.id);
    if (error) setMsg(error.message);
    else { const old = ownPath(p.avatar_url); if (old) await supabase.storage.from("avatars").remove([old]); setP({ ...p, avatar_url: null }); load(); }
    setPhotoBusy(false);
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
          <div className="relative">
            <Avatar name={p.username} url={p.avatar_url} size={84} />
            <label className="absolute -bottom-1 -right-1 grid h-9 w-9 cursor-pointer place-items-center rounded-full shadow" style={{ background: "var(--brand)", color: "var(--on-brand)", opacity: photoBusy ? 0.6 : 1 }} aria-label="Changer ma photo de profil">
              <Camera size={18} />
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={photoBusy} onChange={(e) => { changePhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            </label>
          </div>
          {p.avatar_url && <button className="mt-2 flex items-center gap-1 text-xs underline" style={{ color: "var(--mute)" }} onClick={removePhoto} disabled={photoBusy}><Trash2 size={13} />Retirer la photo</button>}
          {photoBusy && <p role="status" className="mt-1 text-xs" style={{ color: "var(--mute)" }}>Envoi en cours…</p>}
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
        {tab === "quiz" && <div className="mt-3"><QuizGrid quizzes={quizzes} owner empty="Publie ton premier quiz avec le bouton +." /></div>}
        <div className="mt-3 flex flex-col gap-2">
          {tab === "records" && (recs.length ? recs.map((r) => (
            <Link key={r.quiz_id} href={`/quiz/${r.quiz_id}`} className="card !p-3">
              <b className="break-words">{r.quizzes?.title}</b><p className="text-xs" style={{ color: "var(--mute)" }}>Record : {r.best_pct}% · {r.attempts} tentative{r.attempts > 1 ? "s" : ""}</p>
            </Link>)) : empty("Joue un quiz pour établir ton premier record."))}
        </div>
      </div>
    </>
  );
}
