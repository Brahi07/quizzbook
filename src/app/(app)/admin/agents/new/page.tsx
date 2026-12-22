"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import AgentForm from "@/components/admin/AgentForm";
import { EmptyState, Loading, PageHeader } from "@/components/ui";
import { alertDialog } from "@/components/ui/Dialog";
import { DEFAULT_AGENT, createAgent, setAgentBackground, uploadAgentPhoto } from "@/lib/agents";
import { supabase } from "@/lib/supabase/client";

export default function NewAgent() {
  const router = useRouter();
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => { supabase.rpc("is_admin").then(({ data }) => setOk(!!data)); }, []);
  if (ok === null) return <Loading />;
  if (!ok) return <><PageHeader title="Créer un agent" back /><EmptyState icon={<Lock size={30} />} title="Accès réservé" /></>;
  return (
    <>
      <PageHeader title="Créer un agent" back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <AgentForm initial={DEFAULT_AGENT} submitLabel="Créer l'agent" onSubmit={async (c, photo, background) => {
          const r = await createAgent(c);
          if (photo) {
            // L'agent existe déjà : un échec de photo ne doit pas faire recommencer la création.
            try { await uploadAgentPhoto(r.agent_id, r.user_id, photo); }
            catch (e) { await alertDialog(`Agent créé, mais la photo n'a pas été enregistrée : ${e instanceof Error ? e.message : "erreur"}`); }
          }
          if (background) {
            try { await setAgentBackground(r.agent_id, r.user_id, background); }
            catch (e) { await alertDialog(`Agent créé, mais l'image de fond n'a pas été enregistrée : ${e instanceof Error ? e.message : "erreur"}`); }
          }
          router.replace(`/admin/agents/${r.agent_id}`);
        }} />
      </div>
    </>
  );
}
