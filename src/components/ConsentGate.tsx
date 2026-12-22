"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ConsentCheck from "@/components/ConsentForm";
import { supabase } from "@/lib/supabase/client";

/** Demande l'acceptation des versions en vigueur aux membres qui ne l'ont pas encore donnée. */
export default function ConsentGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [needed, setNeeded] = useState(false);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState("");
  // En cas d'erreur réseau on n'enferme personne : la vérification recommence à la prochaine ouverture.
  useEffect(() => { supabase.rpc("consent_needed").then(({ data }) => setNeeded(data === true)); }, []);
  if (!needed) return <>{children}</>;
  async function accept(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("accept_legal", { p_adult: ok });
    if (error) setErr(error.message); else setNeeded(false);
  }
  return (
    <form onSubmit={accept} className="pop flex min-h-0 flex-1 flex-col justify-center gap-4 overflow-y-auto px-6 py-8">
      <h2 className="text-xl font-extrabold">Avant de continuer</h2>
      <p className="text-sm" style={{ color: "var(--mute)" }}>QuizzBook est réservé aux adultes. Merci de lire et d&apos;accepter nos règles.</p>
      <ConsentCheck checked={ok} onChange={setOk} />
      {err && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{err}</p>}
      <button className="btn btn-brand" disabled={!ok}>Accepter et continuer</button>
      <button type="button" className="text-sm underline" style={{ color: "var(--mute)" }} onClick={async () => { await supabase.auth.signOut(); router.replace("/login"); }}>Me déconnecter</button>
      <a className="text-center text-sm underline" style={{ color: "var(--mute)" }} href="/suppression-compte">Demander la suppression de mon compte</a>
    </form>
  );
}
