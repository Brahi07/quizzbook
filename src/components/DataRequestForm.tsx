"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase/client";

const KINDS = [["delete", "Supprimer mon compte et mes données"], ["access", "Savoir quelles données vous avez"], ["copy", "Obtenir une copie"], ["rectify", "Corriger mes données"], ["other", "Autre demande"]];

/** Demande relative aux données. Sans compte connecté, l'e-mail est demandé. */
export default function DataRequestForm({ askEmail }: { askEmail?: boolean }) {
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState("delete");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setState(null);
    const { error } = await supabase.rpc("submit_data_request", { p_email: email, p_kind: kind, p_message: message });
    setBusy(false);
    if (error) return setState({ ok: false, t: error.message });
    setMessage(""); setState({ ok: true, t: "Demande enregistrée. Nous vérifierons ton identité par e-mail avant d'agir." });
  }
  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      {askEmail && <input className="field" type="email" required placeholder="E-mail de ton compte" value={email} onChange={(e) => setEmail(e.target.value)} />}
      <select className="field" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type de demande">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <textarea className="field" rows={3} maxLength={2000} placeholder="Précisions (facultatif)" value={message} onChange={(e) => setMessage(e.target.value)} />
      <button className="btn btn-brand" disabled={busy}>{busy ? "…" : "Envoyer la demande"}</button>
      {state && <p role="status" className="text-sm" style={{ color: state.ok ? "var(--ok)" : "var(--bad)" }}>{state.t}</p>}
    </form>
  );
}
