"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getUid } from "@/lib/session";
import { compressImage } from "@/lib/image";
import { sniffBlob } from "@/lib/filecheck";
import { Image as ImageIcon, Link2, Type, HelpCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { VISIBILITY_LABELS, type StatusKind, type StatusVisibility } from "@/lib/types";
import UserSearch, { type FoundUser } from "@/components/UserSearch";
import { PageHeader } from "@/components/ui";

const COLORS = ["#0A7C83", "#172B3A", "#1D6FB8", "#127A4B", "#B45309", "#C62F36", "#475569"];
const MAX_MB = 50;
const TABS: { id: StatusKind; label: string; Icon: typeof Type }[] = [
  { id: "text", label: "Texte", Icon: Type }, { id: "image", label: "Photo / vidéo", Icon: ImageIcon },
  { id: "link", label: "Lien", Icon: Link2 }, { id: "quiz", label: "Quiz", Icon: HelpCircle },
];

export default function NewStatus() {
  const router = useRouter();
  const [tab, setTab] = useState<StatusKind>("text");
  const [body, setBody] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [quizzes, setQuizzes] = useState<{ id: string; title: string }[]>([]);
  const [quizId, setQuizId] = useState("");
  const [visibility, setVisibility] = useState<StatusVisibility>("public");
  const [people, setPeople] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.from("quizzes").select("id,title").eq("status", "published").order("published_at", { ascending: false }).limit(50)
      .then(({ data }) => setQuizzes(data ?? []));
  }, []);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const u = URL.createObjectURL(file); setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  function pickFile(f: File | null) {
    setError("");
    if (!f) return setFile(null);
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) return setError("Choisis une image ou une vidéo.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Fichier trop lourd (maximum ${MAX_MB} Mo).`);
    setFile(f);
  }

  async function publish() {
    setError("");
    if (tab === "text" && !body.trim()) return setError("Écris quelque chose.");
    if (tab === "image" && !file) return setError("Ajoute une photo ou une vidéo.");
    if (tab === "link" && !/^https?:\/\/\S+$/i.test(link.trim())) return setError("Le lien doit commencer par http:// ou https://");
    if (tab === "quiz" && !quizId) return setError("Choisis un quiz.");
    if ((visibility === "selected") && !people.length) return setError("Sélectionne au moins une personne.");

    setBusy(true);
    const uid = await getUid();
    if (!uid) { setBusy(false); return setError("Session expirée."); }

    let media_path: string | null = null; let kind: StatusKind = tab;
    if (tab === "image" && file) {
      kind = file.type.startsWith("video/") ? "video" : "image";
      // Les photos sont réduites avant l'envoi (1280 px, JPEG) : elles s'ouvrent beaucoup plus vite chez les autres.
      const toSend: Blob = kind === "image" ? await compressImage(file) : file;
      const ext = toSend !== file ? "jpg" : (file.name.split(".").pop() || (kind === "video" ? "mp4" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const real = await sniffBlob(toSend, kind === "video" ? "video" : "image");
      if (!real) { setBusy(false); return setError("Ce fichier n'est pas une vraie photo ou vidéo valide."); }
      media_path = `${uid}/${crypto.randomUUID()}.${ext}`;
      const { error: up } = await supabase.storage.from("statuses").upload(media_path, toSend, { contentType: real, upsert: false, cacheControl: "31536000" });
      if (up) { setBusy(false); return setError(`Envoi impossible : ${up.message}`); }
    }
    const { data: st, error: e1 } = await supabase.from("statuses").insert({
      user_id: uid, kind, body: body.trim() || null, bg_color: color, media_path,
      link_url: tab === "link" ? link.trim() : null, quiz_id: tab === "quiz" ? quizId : null, visibility,
    }).select("id").single();
    if (e1 || !st) {
      if (media_path) await supabase.storage.from("statuses").remove([media_path]);
      setBusy(false); return setError(e1?.message ?? "Publication impossible.");
    }
    if ((visibility === "selected" || visibility === "except") && people.length) {
      const { error: e2 } = await supabase.from("status_audience").insert(people.map((p) => ({ status_id: st.id, user_id: p.id })));
      if (e2) {
        // Sans audience, une règle « sélectionnées » ou « sauf… » serait fausse : on annule la publication.
        await supabase.from("statuses").delete().eq("id", st.id);
        if (media_path) await supabase.storage.from("statuses").remove([media_path]);
        setBusy(false); return setError("Impossible d'enregistrer la liste de personnes. Rien n'a été publié.");
      }
    }
    router.push("/"); router.refresh();
  }

  return (
    <>
    <PageHeader title="Nouveau statut" back />
    <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-8">
      <div className="tabs no-scrollbar overflow-x-auto" role="tablist">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setTab(id)} role="tab" aria-selected={tab === id} className="tab shrink-0"><Icon size={16} />{label}</button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {(tab === "text" || tab === "link" || tab === "quiz") && (
          <div className="grid min-h-48 place-items-center rounded-xl p-5 text-white" style={{ background: color }}>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={700} rows={4}
              placeholder={tab === "text" ? "Écris ton statut…" : "Ajoute un message (facultatif)"}
              className="w-full resize-none bg-transparent text-center text-2xl font-bold placeholder-white/60 outline-none" />
          </div>
        )}
        {(tab === "text" || tab === "link" || tab === "quiz") && (
          <div className="flex flex-wrap gap-2.5">{COLORS.map((c) => <button key={c} onClick={() => setColor(c)} aria-label={`Couleur ${c}`} className="h-8 w-8 rounded-full" style={{ background: c, outline: color === c ? "2px solid var(--ink)" : "none", outlineOffset: 2 }} />)}</div>
        )}

        {tab === "image" && (
          <>
            <label className="grid min-h-48 cursor-pointer place-items-center rounded-xl border-2 border-dashed p-4 text-center" style={{ borderColor: "var(--line)", background: "var(--card)" }}>
              {preview && file ? (file.type.startsWith("video/")
                ? <video src={preview} controls playsInline className="max-h-72 rounded-xl" />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={preview} alt="Aperçu" className="max-h-72 rounded-xl" />)
                : <span style={{ color: "var(--mute)" }}>Touche pour choisir une photo ou une vidéo (max {MAX_MB} Mo)</span>}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
            </label>
            <input className="field" placeholder="Légende (facultatif)" value={body} onChange={(e) => setBody(e.target.value)} maxLength={700} />
          </>
        )}
        {tab === "link" && <input className="field" placeholder="https://…" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} />}
        {tab === "quiz" && (
          <select className="field" value={quizId} onChange={(e) => setQuizId(e.target.value)}>
            <option value="">Choisis un quiz publié…</option>
            {quizzes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
          </select>
        )}

        <div className="mt-2">
          <p className="mb-1 text-sm font-semibold">Qui peut voir ce statut ?</p>
          <select className="field" value={visibility} onChange={(e) => { setVisibility(e.target.value as StatusVisibility); setPeople([]); }}>
            {(Object.keys(VISIBILITY_LABELS) as StatusVisibility[]).map((v) => <option key={v} value={v}>{VISIBILITY_LABELS[v]}</option>)}
          </select>
          <p className="mt-1 text-xs" style={{ color: "var(--mute)" }}>Visible 24 h. Les règles sont vérifiées par le serveur, pas seulement masquées dans l&apos;application.</p>
        </div>
        {(visibility === "selected" || visibility === "except") && (
          <div>
            <p className="mb-2 text-sm font-semibold">{visibility === "selected" ? "Personnes autorisées" : "Personnes exclues"}</p>
            <div className="mb-2 flex flex-wrap gap-2">
              {people.map((p) => <span key={p.id} className="chip chip-brand gap-1 !text-sm">{p.username}<button onClick={() => setPeople(people.filter((x) => x.id !== p.id))} aria-label="Retirer"><X size={14} /></button></span>)}
            </div>
            <UserSearch onPick={(u) => setPeople((a) => a.some((x) => x.id === u.id) ? a : [...a, u])} />
          </div>
        )}

        {error && <p className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>}
        <button className="btn btn-brand mt-2" disabled={busy} onClick={publish}>{busy ? "Publication…" : "Publier le statut"}</button>
      </div>
    </div>
    </>
  );
}
