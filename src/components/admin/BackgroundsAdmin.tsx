"use client";
import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, ImagePlus, Pencil, Replace, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { getUid } from "@/lib/session";
import { compressImage } from "@/lib/image";
import { signMany } from "@/lib/media";
import { confirmDialog, promptDialog } from "@/components/ui/Dialog";

type Row = { id: string; name: string; path: string; thumb_path: string; active: boolean };
const BUCKET = "chat-backgrounds";
const MAX_RAW_MB = 15;

/** Pour smartphone et réseau lent : image principale 1080 px (≈100-250 Ko) + miniature 320 px (≈10-20 Ko). */
async function prepare(file: File): Promise<{ full: Blob; thumb: Blob }> {
  const [full, thumb] = await Promise.all([compressImage(file, 1080, 0.72), compressImage(file, 320, 0.6)]);
  if (full.size > 1.9 * 1024 * 1024) throw new Error("Image trop lourde même après compression (2 Mo maximum). Choisis une image plus simple.");
  return { full, thumb };
}
const ext = (b: Blob) => (b.type === "image/png" ? "png" : b.type === "image/webp" ? "webp" : "jpg");

export default function BackgroundsAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("chat_backgrounds").select("id,name,path,thumb_path,active").order("created_at", { ascending: false }).returns<Row[]>();
    if (error) setMsg({ ok: false, t: error.message });
    const list = data ?? []; setRows(list);
    if (list.length) setThumbs(await signMany(BUCKET, list.map((r) => r.thumb_path)));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u);
  }, [file]);

  function check(f: File | null): File | null {
    if (!f) return null;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setMsg({ ok: false, t: "Formats acceptés : JPEG, PNG ou WebP." }); return null; }
    if (f.size > MAX_RAW_MB * 1024 * 1024) { setMsg({ ok: false, t: `Image trop lourde (${MAX_RAW_MB} Mo maximum avant compression).` }); return null; }
    setMsg(null); return f;
  }

  async function upload(f: File) {
    const { full, thumb } = await prepare(f);
    const id = crypto.randomUUID();
    const path = `${id}.${ext(full)}`, thumb_path = `thumb-${id}.${ext(thumb)}`;
    const a = await supabase.storage.from(BUCKET).upload(path, full, { contentType: full.type, upsert: false, cacheControl: "31536000" });
    if (a.error) throw new Error(`Envoi impossible : ${a.error.message}`);
    const b = await supabase.storage.from(BUCKET).upload(thumb_path, thumb, { contentType: thumb.type, upsert: false, cacheControl: "31536000" });
    if (b.error) { await supabase.storage.from(BUCKET).remove([path]); throw new Error(`Envoi impossible : ${b.error.message}`); }
    return { path, thumb_path };
  }

  async function publish() {
    const n = name.trim();
    if (!file) return setMsg({ ok: false, t: "Choisis une image." });
    if (!n) return setMsg({ ok: false, t: "Donne un nom à l'arrière-plan." });
    setBusy("new"); setMsg(null);
    try {
      const up = await upload(file);
      const { error } = await supabase.from("chat_backgrounds").insert({ name: n, ...up, active: true, created_by: await getUid() });
      if (error) { await supabase.storage.from(BUCKET).remove([up.path, up.thumb_path]); throw new Error(error.message); }
      setFile(null); setName(""); setMsg({ ok: true, t: "Arrière-plan publié." }); await load();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(null);
  }

  async function replaceImage(r: Row, f: File | null) {
    if (!check(f)) return;
    setBusy(r.id); setMsg(null);
    try {
      const up = await upload(f!);
      const { error } = await supabase.from("chat_backgrounds").update({ ...up, updated_at: new Date().toISOString() }).eq("id", r.id);
      if (error) { await supabase.storage.from(BUCKET).remove([up.path, up.thumb_path]); throw new Error(error.message); }
      await supabase.storage.from(BUCKET).remove([r.path, r.thumb_path]);
      setMsg({ ok: true, t: "Image remplacée." }); await load();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(null);
  }

  async function rename(r: Row) {
    const v = await promptDialog({ title: "Nom de l'arrière-plan", ok: "Enregistrer", input: { type: "text", placeholder: r.name, minLength: 1 } });
    if (!v?.trim()) return;
    const { error } = await supabase.from("chat_backgrounds").update({ name: v.trim().slice(0, 40), updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) setMsg({ ok: false, t: error.message }); else load();
  }

  async function toggle(r: Row) {
    setBusy(r.id);
    const { error } = await supabase.from("chat_backgrounds").update({ active: !r.active, updated_at: new Date().toISOString() }).eq("id", r.id);
    setBusy(null);
    if (error) setMsg({ ok: false, t: error.message }); else { setMsg({ ok: true, t: r.active ? "Arrière-plan désactivé : il n'est plus proposé." : "Arrière-plan réactivé." }); load(); }
  }

  async function remove(r: Row) {
    if (!(await confirmDialog({ title: "Supprimer cet arrière-plan ?", message: `« ${r.name} » sera retiré des conversations qui l'utilisent.`, ok: "Supprimer", danger: true }))) return;
    setBusy(r.id);
    const { error } = await supabase.from("chat_backgrounds").delete().eq("id", r.id);
    if (error) { setBusy(null); return setMsg({ ok: false, t: error.message }); }
    await supabase.storage.from(BUCKET).remove([r.path, r.thumb_path]);
    setBusy(null); load();
  }

  return (
    <section className="mt-8" aria-labelledby="bg-title">
      <h2 id="bg-title" className="text-lg font-bold">Arrière-plans des discussions</h2>
      <p className="mb-3 mt-1 text-sm" style={{ color: "var(--mute)" }}>Images proposées aux utilisateurs pour personnaliser leurs conversations. Elles sont réduites automatiquement pour les smartphones.</p>

      <div className="card flex flex-col gap-3">
        {preview ? (
          <div className="relative mx-auto aspect-[3/4] w-40 overflow-hidden rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Aperçu avant publication" className="h-full w-full object-cover" />
            <div className="chat-veil absolute inset-0" />
            <span className="absolute left-2 top-4 rounded-2xl px-2.5 py-1 text-xs" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>Aperçu</span>
            <span className="absolute bottom-4 right-2 rounded-2xl px-2.5 py-1 text-xs" style={{ background: "var(--brand-soft)" }}>avec voile</span>
            <button type="button" className="icon-btn absolute right-1 top-1 !h-8 !w-8 bg-black/60 text-white" onClick={() => setFile(null)} aria-label="Retirer l'image"><X size={16} /></button>
          </div>
        ) : (
          <label className="grid min-h-24 cursor-pointer place-items-center rounded-xl border-2 border-dashed p-4 text-center text-sm" style={{ borderColor: "var(--line)", color: "var(--mute)" }}>
            <span className="flex items-center gap-2"><ImagePlus size={20} />Importer une image</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { setFile(check(e.target.files?.[0] ?? null)); e.target.value = ""; }} />
          </label>
        )}
        <input className="field" placeholder="Nom de l'arrière-plan" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="Nom de l'arrière-plan" />
        <button className="btn btn-brand" onClick={publish} disabled={busy !== null || !file || !name.trim()}>{busy === "new" ? "Publication…" : "Publier l'arrière-plan"}</button>
      </div>
      {msg && <p role="status" className="mt-3 text-sm font-semibold" style={{ color: msg.ok ? "var(--ok)" : "var(--bad)" }}>{msg.t}</p>}

      <div className="mt-4 flex flex-col gap-2">
        {rows === null ? null : rows.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Aucun arrière-plan pour l&apos;instant.</p> : rows.map((r) => (
          <div key={r.id} className="card flex items-center gap-3 !p-2.5" style={{ opacity: r.active ? 1 : 0.7 }}>
            <span className="h-16 w-12 shrink-0 overflow-hidden rounded-lg" style={{ background: "var(--bg)" }}>
              {thumbs[r.thumb_path] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumbs[r.thumb_path]} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate">{r.name}</b>
              <span className="text-xs font-semibold" style={{ color: r.active ? "var(--ok)" : "var(--mute)" }}>{r.active ? "Actif" : "Désactivé"}</span>
            </span>
            <button className="icon-btn" onClick={() => rename(r)} disabled={busy !== null} aria-label="Renommer"><Pencil size={17} /></button>
            <label className="icon-btn cursor-pointer" aria-label="Remplacer l'image" style={busy ? { opacity: 0.4 } : undefined}><Replace size={17} />
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy !== null} onChange={(e) => { replaceImage(r, e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
            <button className="icon-btn" onClick={() => toggle(r)} disabled={busy !== null} aria-label={r.active ? "Désactiver" : "Activer"}>{r.active ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            <button className="icon-btn" style={{ color: "var(--bad)" }} onClick={() => remove(r)} disabled={busy !== null} aria-label="Supprimer"><Trash2 size={17} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
