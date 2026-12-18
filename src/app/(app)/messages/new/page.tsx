"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { getUid } from "@/lib/session";
import UserSearch, { type FoundUser } from "@/components/UserSearch";
import { PageHeader } from "@/components/ui";

export default function NewChat() {
  const router = useRouter();
  const [tab, setTab] = useState<"direct" | "group">("direct");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");

  async function direct(u: FoundUser) {
    setBusy(true); setError("");
    const { data, error } = await supabase.rpc("start_direct_chat", { p_other: u.id });
    setBusy(false);
    if (error) return setError(error.message);
    router.replace(`/messages/${data as string}`);
  }
  async function group() {
    if (!title.trim()) return setError("Donne un nom au groupe.");
    if (!picked.length) return setError("Ajoute au moins une personne.");
    setBusy(true); setError("");
    const { data, error } = await supabase.rpc("create_group", { p_title: title, p_members: picked.map((p) => p.id) });
    setBusy(false);
    if (error) return setError(error.message);
    router.replace(`/messages/${data as string}`);
  }
  async function pick(u: FoundUser) {
    if (tab === "direct") return direct(u);
    const me = await getUid();
    if (u.id !== me && !picked.some((p) => p.id === u.id)) setPicked((p) => [...p, u]);
  }

  return (
    <>
      <PageHeader title="Nouvelle discussion" back />
      <div className="tabs shrink-0" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === "direct"} onClick={() => { setTab("direct"); setError(""); }}>Discussion</button>
        <button role="tab" className="tab" aria-selected={tab === "group"} onClick={() => { setTab("group"); setError(""); }}>Groupe</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-3">
          {tab === "group" && (
            <>
              <input className="field" placeholder="Nom du groupe" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} aria-label="Nom du groupe" />
              {picked.length > 0 && <div className="flex flex-wrap gap-1.5">{picked.map((p) => <span key={p.id} className="chip chip-brand gap-1">{p.username}<button onClick={() => setPicked(picked.filter((x) => x.id !== p.id))} aria-label={`Retirer ${p.username}`}><X size={12} /></button></span>)}</div>}
            </>
          )}
          <UserSearch onPick={pick} placeholder={tab === "direct" ? "Chercher un joueur (pseudo ou QB-…)" : "Ajouter des membres…"} />
          {tab === "group" && <button className="btn btn-brand" disabled={busy} onClick={group}>{busy ? "Création…" : `Créer le groupe${picked.length ? ` (${picked.length + 1} membres)` : ""}`}</button>}
          {error && <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{error}</p>}
        </div>
      </div>
    </>
  );
}
