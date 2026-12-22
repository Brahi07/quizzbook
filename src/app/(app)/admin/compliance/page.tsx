"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { EmptyState, Loading, PageHeader } from "@/components/ui";
import { confirmDialog } from "@/components/ui/Dialog";
import { accountAction } from "@/lib/account";
import { DOCS, FIELDS, V1 } from "@/lib/legal";
import { supabase } from "@/lib/supabase/client";

type Req = { id: string; email: string; kind: string; message: string; status: string; created_at: string; account_id: string | null };
type Report = { id: string; target_type: string; target_id: string; reason: string; status: string; created_at: string; preview: string | null };
type Incident = { id: string; title: string; description: string; severity: string; status: string; detected_at: string; authority_notified_at: string | null; users_notified_at: string | null };
type Data = { requests: Req[]; reports: Report[]; incidents: Incident[]; deletions: number; consents: { accounts: number; accepted: number; analytics: number }; log: { at: string; action: string; target: string }[] };

const TABS = [["demandes", "Demandes"], ["signalements", "Signalements"], ["documents", "Documents"], ["incidents", "Incidents"], ["suivi", "Suivi"]] as const;
const KIND: Record<string, string> = { delete: "Suppression", access: "Accès", copy: "Copie", rectify: "Rectification", other: "Autre" };
const STATUS: Record<string, string> = { open: "À traiter", in_progress: "En cours", done: "Traitée", rejected: "Refusée", reviewed: "Traité", dismissed: "Rejeté" };
const date = (s: string) => new Date(s).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function Compliance() {
  const [ok, setOk] = useState<boolean | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("demandes");
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [slug, setSlug] = useState<(typeof DOCS)[number]["slug"]>("conditions");
  const [body, setBody] = useState("");
  const [version, setVersion] = useState(1);
  const [inc, setInc] = useState({ title: "", description: "", severity: "moyenne" });

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_compliance");
    if (error) setMsg(error.message); else setD(data as Data);
  }, []);
  useEffect(() => {
    supabase.rpc("is_admin").then(({ data }) => {
      setOk(!!data);
      if (data) { load(); supabase.from("legal_settings").select("*").maybeSingle().then((r) => setSettings(r.data ?? {})); }
    });
  }, [load]);
  useEffect(() => {
    supabase.from("legal_documents").select("version,body").eq("slug", slug).order("version", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { setBody(data?.body ?? V1[slug]); setVersion(data?.version ?? 1); });
  }, [slug, d]);

  async function rpc(name: string, args: Record<string, unknown>, done = "Enregistré.") {
    const { error } = await supabase.rpc(name, args);
    setMsg(error ? error.message : done); if (!error) await load();
  }
  async function account(action: string, user_id: string, title: string) {
    if (!(await confirmDialog({ title, ok: "Confirmer", danger: true }))) return false;
    setMsg("Patiente…");
    const err = await accountAction({ action, user_id });
    setMsg(err ?? "Fait."); await load();
    return !err;
  }

  if (ok === null) return <Loading />;
  if (!ok) return <><PageHeader title="Conformité" back /><EmptyState icon={<Lock size={30} />} title="Accès réservé" /></>;
  const small = "btn btn-ghost !min-h-9 text-xs";
  const mute = { color: "var(--mute)" };
  return (
    <>
      <PageHeader title="Conformité" back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4">
          {TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} className={`btn shrink-0 text-xs ${tab === k ? "btn-brand" : "btn-ghost"}`} onClick={() => { setTab(k); setMsg(""); }}>{l}</button>)}
        </div>
        {msg && <p role="status" className="mt-2 text-sm" style={{ color: "var(--accent)" }}>{msg}</p>}
        {!d ? <Loading /> : (
          <div className="mt-3 flex flex-col gap-2">
            {tab === "demandes" && (!d.requests.length ? <p className="text-sm" style={mute}>Aucune demande.</p> : d.requests.map((r) => (
              <div key={r.id} className="card !p-3 text-sm">
                <b>{KIND[r.kind]}</b> · {STATUS[r.status]} · <span style={mute}>{date(r.created_at)}</span>
                <p className="break-all">{r.email}{!r.account_id && " (aucun compte à cette adresse)"}</p>
                {r.message && <p className="break-words" style={mute}>{r.message}</p>}
                {(r.status === "open" || r.status === "in_progress") && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className={small} onClick={() => rpc("admin_update_request", { p_id: r.id, p_status: "in_progress", p_note: null })}>En cours</button>
                    <button className={small} onClick={() => rpc("admin_update_request", { p_id: r.id, p_status: "done", p_note: null })}>Traitée</button>
                    <button className={small} onClick={() => rpc("admin_update_request", { p_id: r.id, p_status: "rejected", p_note: null })}>Refuser</button>
                    {r.kind === "delete" && r.account_id && <button className="btn btn-danger !min-h-9 text-xs" onClick={async () => { if (await account("admin_delete", r.account_id!, "Identité vérifiée ? Supprimer définitivement ce compte ?")) await rpc("admin_update_request", { p_id: r.id, p_status: "done", p_note: null }); }}>Supprimer le compte</button>}
                  </div>
                )}
              </div>
            )))}
            {tab === "signalements" && (!d.reports.length ? <p className="text-sm" style={mute}>Aucun signalement.</p> : d.reports.map((r) => (
              <div key={r.id} className="card !p-3 text-sm">
                <b>{r.target_type}</b> · {STATUS[r.status]} · <span style={mute}>{date(r.created_at)}</span>
                <p className="break-words">Motif : {r.reason}</p>
                <p className="break-words" style={mute}>Contenu : {r.preview ?? "déjà supprimé"}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.target_type === "quiz" && <Link className={small} href={`/quiz/${r.target_id}`}>Voir</Link>}
                  {r.target_type === "user" && <><Link className={small} href={`/u/${r.target_id}`}>Voir</Link><button className="btn btn-danger !min-h-9 text-xs" onClick={() => account("suspend", r.target_id, "Suspendre ce compte ?")}>Suspendre le compte</button><button className={small} onClick={() => account("unsuspend", r.target_id, "Réactiver ce compte ?")}>Réactiver</button></>}
                  {r.status === "open" && r.target_type !== "user" && <button className="btn btn-danger !min-h-9 text-xs" onClick={async () => { if (await confirmDialog({ title: "Retirer ce contenu ?", ok: "Retirer", danger: true })) await rpc("admin_handle_report", { p_id: r.id, p_remove: true }, "Contenu retiré."); }}>Retirer le contenu</button>}
                  {r.status === "open" && <button className={small} onClick={() => rpc("admin_handle_report", { p_id: r.id, p_remove: false }, "Signalement clos.")}>Clore sans retrait</button>}
                </div>
              </div>
            )))}
            {tab === "documents" && (
              <>
                <h2 className="font-bold">Coordonnées officielles</h2>
                {FIELDS.map(([k, l]) => <label key={k} className="text-sm" style={mute}>{l}<input className="field" value={settings[k] ?? ""} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} /></label>)}
                <button className="btn btn-brand" onClick={() => rpc("admin_save_legal_settings", { p: settings })}>Enregistrer les coordonnées</button>
                <h2 className="mt-4 font-bold">Versions des documents</h2>
                <select className="field" value={slug} onChange={(e) => setSlug(e.target.value as typeof slug)} aria-label="Document">{DOCS.map((x) => <option key={x.slug} value={x.slug}>{x.title}</option>)}</select>
                <p className="text-sm" style={mute}>Version en vigueur : {version} · <Link className="underline" href={`/legal/${slug}`}>lire</Link></p>
                <textarea className="field" rows={12} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Texte du document" />
                <button className="btn btn-ghost" onClick={async () => { if (await confirmDialog({ title: "Publier une nouvelle version ?", message: "Pour les conditions ou la confidentialité, chaque membre devra accepter à nouveau.", ok: "Publier" })) await rpc("admin_publish_document", { p_slug: slug, p_body: body }, "Nouvelle version publiée."); }}>Publier la version {version + 1}</button>
              </>
            )}
            {tab === "incidents" && (
              <>
                <input className="field" placeholder="Titre de l'incident" value={inc.title} onChange={(e) => setInc({ ...inc, title: e.target.value })} />
                <textarea className="field" rows={3} placeholder="Ce qui s'est passé, données concernées" value={inc.description} onChange={(e) => setInc({ ...inc, description: e.target.value })} />
                <select className="field" value={inc.severity} onChange={(e) => setInc({ ...inc, severity: e.target.value })} aria-label="Gravité"><option value="faible">Faible</option><option value="moyenne">Moyenne</option><option value="elevee">Élevée</option></select>
                <button className="btn btn-brand" disabled={inc.title.trim().length < 3} onClick={async () => { await rpc("admin_save_incident", { p: inc }); setInc({ title: "", description: "", severity: "moyenne" }); }}>Enregistrer l&apos;incident</button>
                {d.incidents.map((i) => (
                  <div key={i.id} className="card !p-3 text-sm">
                    <b>{i.title}</b> · {i.severity} · {i.status} · <span style={mute}>{date(i.detected_at)}</span>
                    <p className="break-words" style={mute}>{i.description}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className={small} disabled={!!i.authority_notified_at} onClick={() => rpc("admin_save_incident", { p: { id: i.id, authority_notified: true } })}>{i.authority_notified_at ? "Autorité prévenue ✓" : "Autorité prévenue"}</button>
                      <button className={small} disabled={!!i.users_notified_at} onClick={() => rpc("admin_save_incident", { p: { id: i.id, users_notified: true } })}>{i.users_notified_at ? "Membres prévenus ✓" : "Membres prévenus"}</button>
                      {i.status !== "clos" && <button className={small} onClick={() => rpc("admin_save_incident", { p: { id: i.id, status: "clos" } })}>Clore</button>}
                    </div>
                  </div>
                ))}
              </>
            )}
            {tab === "suivi" && (
              <>
                <p className="text-sm">Acceptation des règles : <b>{d.consents.accepted}/{d.consents.accounts}</b> comptes<br />Mesure d&apos;audience acceptée : <b>{d.consents.analytics}</b><br />Comptes supprimés : <b>{d.deletions}</b></p>
                <h2 className="mt-3 font-bold">Journal des administrateurs</h2>
                {d.log.map((l, i) => <p key={i} className="break-words text-xs"><span style={mute}>{date(l.at)} </span>{l.action} — {l.target}</p>)}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
