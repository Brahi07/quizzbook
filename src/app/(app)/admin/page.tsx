"use client";
import { sniffBlob } from "@/lib/filecheck";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Bot, ChevronRight, Lock, Play, Trash2, Upload } from "lucide-react";
import { confirmDialog } from "@/components/ui/Dialog";
import { EmptyState, Loading, PageHeader } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import BackgroundsAdmin from "@/components/admin/BackgroundsAdmin";
import { SOUND_LABELS, SOUND_ORDER, play, reloadSounds, type SoundEvent } from "@/lib/sounds";

type Row = { event: SoundEvent; url: string | null; path: string | null };
const MAX_KB = 1024;

export default function Admin() {
  const [ok, setOk] = useState<boolean | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data } = await supabase.from("sound_settings").select("event,url,path").returns<Row[]>();
    setRows(SOUND_ORDER.map((e) => data?.find((r) => r.event === e) ?? { event: e, url: null, path: null }));
    await reloadSounds();
  }
  useEffect(() => {
    supabase.rpc("is_admin").then(({ data }) => { setOk(!!data); if (data) load(); });
  }, []);

  async function upload(event: SoundEvent, file: File | null) {
    setMsg("");
    if (!file) return;
    if (!file.type.startsWith("audio/")) return setMsg("Choisis un fichier audio (mp3, wav, ogg…).");
    if (file.size > MAX_KB * 1024) return setMsg(`Fichier trop lourd (maximum ${MAX_KB} Ko). Utilise un son court.`);
    const real = await sniffBlob(file, "audio");
    if (!real) return setMsg("Ce fichier n'est pas un vrai fichier audio.");
    setBusy(event);
    const old = rows.find((r) => r.event === event)?.path;
    const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `${event}-${Date.now()}.${ext}`;
    const { error: up } = await supabase.storage.from("sounds").upload(path, file, { contentType: real, upsert: false });
    if (up) { setBusy(null); return setMsg(`Envoi impossible : ${up.message}`); }
    const { data: pub } = supabase.storage.from("sounds").getPublicUrl(path);
    const { error } = await supabase.from("sound_settings").upsert({ event, url: pub.publicUrl, path, updated_at: new Date().toISOString() });
    if (error) { await supabase.storage.from("sounds").remove([path]); setBusy(null); return setMsg(error.message); }
    if (old) await supabase.storage.from("sounds").remove([old]);
    await load(); setBusy(null); setMsg("Son enregistré.");
  }

  async function remove(event: SoundEvent) {
    if (!(await confirmDialog({ title: "Supprimer ce son ?", message: SOUND_LABELS[event], ok: "Supprimer", danger: true }))) return;
    const old = rows.find((r) => r.event === event)?.path;
    setBusy(event);
    const { error } = await supabase.from("sound_settings").update({ url: null, path: null, updated_at: new Date().toISOString() }).eq("event", event);
    if (!error && old) await supabase.storage.from("sounds").remove([old]);
    await load(); setBusy(null);
  }

  if (ok === null) return <Loading />;
  if (!ok) return <><PageHeader title="Espace admin" back /><EmptyState icon={<Lock size={30} />} title="Accès réservé" text="Cet espace est réservé à l'administrateur."><Link href="/" className="btn btn-ghost">Retour</Link></EmptyState></>;

  return (
    <>
    <PageHeader title="Espace admin" back />
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <Link href="/admin/stats" className="card mb-5 flex min-h-14 items-center gap-3 active:opacity-80">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><BarChart3 size={20} /></span>
        <span className="min-w-0 flex-1"><b className="block">Statistiques</b><span className="text-xs" style={{ color: "var(--mute)" }}>Visites, installations, quiz et défis joués, publications</span></span>
        <ChevronRight size={20} style={{ color: "var(--mute)" }} />
      </Link>
      <Link href="/admin/agents" className="card mb-5 flex min-h-14 items-center gap-3 active:opacity-80">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Bot size={20} /></span>
        <span className="min-w-0 flex-1"><b className="block">Agents IA</b><span className="text-xs" style={{ color: "var(--mute)" }}>Comptes IA qui créent et publient des quiz chaque jour</span></span>
        <ChevronRight size={20} style={{ color: "var(--mute)" }} />
      </Link>
      <Link href="/admin/compliance" className="card mb-5 flex min-h-14 items-center gap-3 active:opacity-80">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Lock size={20} /></span>
        <span className="min-w-0 flex-1"><b className="block">Conformité et confidentialité</b><span className="text-xs" style={{ color: "var(--mute)" }}>Demandes, signalements, documents, incidents</span></span>
        <ChevronRight size={20} style={{ color: "var(--mute)" }} />
      </Link>
      <p className="mb-4 text-sm" style={{ color: "var(--mute)" }}>Sons des actions de l&apos;application. Fichiers audio courts (1 Mo max). Sans son, l&apos;action reste silencieuse.</p>
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.event} className="card">
            <div className="flex items-center justify-between"><b>{SOUND_LABELS[r.event]}</b><span className="text-xs" style={{ color: r.url ? "var(--ok)" : "var(--mute)" }}>{r.url ? "Défini" : "Aucun son"}</span></div>
            <div className="mt-3 flex gap-2">
              <label className="btn btn-ghost flex-1 cursor-pointer !py-2 text-sm"><Upload size={16} />{busy === r.event ? "Envoi…" : r.url ? "Remplacer" : "Ajouter"}
                <input type="file" accept="audio/*" className="hidden" disabled={busy !== null} onChange={(e) => { upload(r.event, e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
              <button className="btn btn-ghost !px-4 !py-2" disabled={!r.url} onClick={() => play(r.event, true)} aria-label="Écouter"><Play size={16} /></button>
              <button className="btn btn-danger !px-4 !py-2" disabled={!r.url || busy !== null} onClick={() => remove(r.event)} aria-label="Supprimer"><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>
      {msg && <p className="mt-3 text-sm" style={{ color: "var(--accent)" }}>{msg}</p>}
      <BackgroundsAdmin />
    </div>
    </>
  );
}
