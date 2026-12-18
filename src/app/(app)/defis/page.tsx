"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getUid } from "@/lib/session";
import { CH_COLS, type Challenge } from "@/lib/challenges";
import ChallengeCard from "@/components/ChallengeCard";
import { EmptyState, Loading, PageHeader } from "@/components/ui";

type Tab = "public" | "mine" | "invites";
const TABS: { id: Tab; label: string }[] = [{ id: "public", label: "Publics" }, { id: "mine", label: "Mes défis" }, { id: "invites", label: "Invitations" }];
type PartRow = { status: string; challenges: Challenge | null };

export default function Defis() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("public");
  const [data, setData] = useState<Record<Tab, Challenge[] | null>>({ public: null, mine: null, invites: null });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const uid = await getUid(); if (!uid) return;
    setError("");
    const [pub, part] = await Promise.all([
      supabase.from("challenges").select(CH_COLS).eq("visibility", "public").order("created_at", { ascending: false }).limit(40).returns<Challenge[]>(),
      supabase.from("challenge_participants").select(`status,challenges(${CH_COLS})`).eq("user_id", uid).in("status", ["accepted", "invited"]).returns<PartRow[]>(),
    ]);
    if (pub.error || part.error) setError((pub.error ?? part.error)!.message);
    const rows = part.data ?? [];
    const next = {
      public: pub.data ?? [],
      mine: rows.filter((r) => r.status === "accepted" && r.challenges).map((r) => r.challenges!).sort((a, b) => b.created_at.localeCompare(a.created_at)),
      invites: rows.filter((r) => r.status === "invited" && r.challenges).map((r) => r.challenges!),
    };
    if (!pub.error && !part.error) { setData(next); cacheSet(`defis:${uid}`, next); }
    else setData((d) => ({ public: d.public ?? [], mine: d.mine ?? [], invites: d.invites ?? [] }));
  }, []);

  useEffect(() => {
    // Ancien lien « Défier » : on redirige vers la création d'un défi.
    const quiz = new URLSearchParams(location.search).get("quiz");
    if (quiz) { router.replace(`/defis/new?quiz=${encodeURIComponent(quiz)}`); return; }
    getUid().then((uid) => { if (!uid) return; const c = cacheGet<Record<Tab, Challenge[]>>(`defis:${uid}`); if (c) setData(c); });
    load();
  }, [load, router]);

  const list = data[tab];
  const invites = data.invites?.length ?? 0;

  return (
    <>
      <PageHeader title="Défis"><Link href="/defis/new" className="btn btn-brand !min-h-9 !px-3 text-sm"><Plus size={18} />Lancer un défi</Link></PageHeader>
      <div className="tabs shrink-0" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
            {t.label}{t.id === "invites" && invites > 0 && <span className="rounded-full px-1.5 text-[11px] font-bold" style={{ background: "var(--bad)", color: "var(--bg)" }}>{invites}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {error && <p className="mb-3 text-sm font-semibold" style={{ color: "var(--bad)" }}>{error} <button className="underline" onClick={load}>Réessayer</button></p>}
        {list === null ? <Loading /> : list.length === 0 ? (
          <EmptyState icon={<Trophy size={30} />}
            title={tab === "public" ? "Aucun défi public pour l'instant" : tab === "mine" ? "Tu n'as pas encore de défi" : "Aucune invitation"}
            text={tab === "invites" ? "Quand quelqu'un t'invite à un défi, il apparaît ici." : "Lance le premier défi : choisis un quiz et invite tes amis."}>
            <Link href="/defis/new" className="btn btn-brand">Lancer un défi</Link>
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-3">{list.map((c) => <ChallengeCard key={c.id} c={c} />)}</div>
        )}
      </div>
    </>
  );
}
