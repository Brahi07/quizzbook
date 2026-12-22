"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import DataRequestForm from "@/components/DataRequestForm";
import { PageHeader } from "@/components/ui";
import { getAnalytics, setAnalytics } from "@/lib/track";
import { supabase } from "@/lib/supabase/client";

const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-5 font-bold">{children}</h2>;

export default function Privacy() {
  const [analytics, setA] = useState(false);
  const [social, setSocial] = useState(true);
  const [msg, setMsg] = useState("");
  const [mic, setMic] = useState("inconnu");
  useEffect(() => {
    setA(getAnalytics() === true);
    supabase.from("privacy_prefs").select("analytics,social_notifications").maybeSingle().then(({ data }) => { if (data) { setA(data.analytics); setSocial(data.social_notifications); } });
    navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => setMic(p.state === "granted" ? "autorisé" : p.state === "denied" ? "refusé" : "pas encore demandé")).catch(() => {});
  }, []);

  async function save(a: boolean, s: boolean) {
    setA(a); setSocial(s); setMsg("");
    setAnalytics(a);
    const { error } = await supabase.rpc("set_privacy_prefs", { p_analytics: a, p_social: s });
    setMsg(error ? error.message : "Préférence enregistrée.");
  }
  async function download() {
    setMsg("Préparation…");
    const { data, error } = await supabase.rpc("export_my_data");
    if (error) return setMsg(error.message);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "mes-donnees-quizzbook.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setMsg("Fichier téléchargé.");
  }
  const toggle = (label: string, help: string, v: boolean, on: (v: boolean) => void) => (
    <label className="flex min-h-12 items-center gap-3"><span className="flex-1">{label}<span className="block text-xs" style={{ color: "var(--mute)" }}>{help}</span></span>
      <input type="checkbox" className="h-5 w-5 accent-[#08C9D2]" checked={v} onChange={(e) => on(e.target.checked)} /></label>
  );

  return (
    <>
      <PageHeader title="Confidentialité" back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <H>Mes choix</H>
        {toggle("Mesure d'audience", "Facultatif : visites et installation liées à ton compte.", analytics, (v) => save(v, social))}
        {toggle("Notifications sociales", "J'aime, abonnés et commentaires.", social, (v) => save(analytics, v))}
        <H>Autorisations de l&apos;appareil</H>
        <p className="text-sm">Micro : <b>{mic}</b> (messages vocaux). Photos et vidéos : tu choisis chaque fichier, sans accès à ta galerie. Ni localisation, ni contacts, ni caméra.</p>
        <H>Mes données</H>
        <div className="flex flex-col gap-2">
          <button className="btn btn-ghost" onClick={download}>Consulter et télécharger mes données</button>
          <Link className="btn btn-ghost" href="/profile">Corriger mon profil</Link>
          <Link className="btn btn-ghost" href="/settings">Supprimer mon compte</Link>
        </div>
        {msg && <p role="status" className="mt-2 text-sm" style={{ color: "var(--accent)" }}>{msg}</p>}
        <H>Faire une demande</H>
        <DataRequestForm />
        <H>Documents</H>
        <Link className="underline" href="/legal">Conditions, confidentialité, charte, IA, mentions légales</Link>
      </div>
    </>
  );
}
