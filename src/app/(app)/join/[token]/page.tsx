"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { Loading, PageHeader } from "@/components/ui";
import GroupAvatar from "@/components/chat/GroupAvatar";

type Preview = { title: string | null; avatar_path: string | null; member_count: number; full: boolean; removed: boolean; conversation_id: string | null };

/** Page ouverte depuis un lien d'invitation : aperçu du groupe et bouton « Rejoindre le groupe ». */
export default function JoinGroup({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.rpc("group_invite_preview", { p_token: token }).then(({ data, error }) => {
      if (error || !data) setErr(error?.message ?? "Lien invalide ou expiré"); else setPv(data as Preview);
      setLoading(false);
    });
  }, [token]);

  async function join() {
    if (busy) return;
    setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("join_group_by_link", { p_token: token });
    if (error || !data) { setBusy(false); return setErr(error?.message ?? "Impossible de rejoindre le groupe"); }
    router.replace(`/messages/${data}`);
  }

  return (
    <>
      <PageHeader title="Invitation à un groupe" back />
      {loading ? <Loading /> : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
          {pv ? (
            <>
              <GroupAvatar path={pv.avatar_path} size={112} />
              <h2 className="max-w-full break-words text-2xl font-extrabold">{pv.title ?? "Groupe"}</h2>
              <p className="text-sm" style={{ color: "var(--mute)" }}>Groupe · {pv.member_count} membre{pv.member_count > 1 ? "s" : ""}</p>
              {pv.conversation_id ? (
                <button className="btn btn-brand mt-3 w-full max-w-xs" onClick={() => router.replace(`/messages/${pv.conversation_id}`)}><MessageCircle size={18} />Tu es déjà dans ce groupe : l&apos;ouvrir</button>
              ) : pv.removed ? (
                <p className="mt-3 text-sm font-semibold" style={{ color: "var(--bad)" }}>Tu as été retiré de ce groupe. Un admin peut te réajouter.</p>
              ) : pv.full ? (
                <p className="mt-3 text-sm font-semibold" style={{ color: "var(--bad)" }}>Ce groupe est complet.</p>
              ) : (
                <button className="btn btn-brand mt-3 w-full max-w-xs" disabled={busy} onClick={join}><LogIn size={18} />{busy ? "Un instant…" : "Rejoindre le groupe"}</button>
              )}
            </>
          ) : <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
          {pv && err && <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        </div>
      )}
    </>
  );
}
