"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Plus } from "lucide-react";
import { Avatar, EmptyState, Loading, PageHeader } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { STATUS_LABELS, fmtDate } from "@/lib/agents";

type Card = { id: string; status: string; specialty: string; name: string; avatar_url: string | null; quizzes_per_day: number; published_today: number; next_at: string | null; failed_24h: number; timezone: string };
type Global = { enabled: boolean; daily_attempt_cap: number; monthly_token_budget: number | null; attempts_24h: number; tokens_today: number; tokens_month: number; day_of_month: number; days_in_month: number };

export default function Agents() {
  const [list, setList] = useState<Card[] | null>(null);
  const [g, setG] = useState<Global | null>(null);
  const [cap, setCap] = useState("");
  const [budget, setBudget] = useState("");
  const [archived, setArchived] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([supabase.rpc("admin_agents_overview", { p_include_retired: archived }), supabase.rpc("admin_agents_global")]);
    if (a.error || b.error) return setErr((a.error ?? b.error)!.message);
    setList(a.data as Card[]);
    const gl = b.data as Global;
    setG(gl); setCap(String(gl.daily_attempt_cap)); setBudget(gl.monthly_token_budget?.toString() ?? "");
  }, [archived]);
  useEffect(() => { load(); }, [load]);

  async function save(p: Record<string, unknown>) {
    const { error } = await supabase.rpc("admin_agents_set_global", { p });
    setErr(error?.message ?? "");
    await load();
  }

  if (err && !list) return <><PageHeader title="Agents IA" back /><EmptyState icon={<Bot size={30} />} title="Accès impossible" text={err} /></>;
  if (!list || !g) return <Loading />;
  const projected = Math.round((g.tokens_month / Math.max(g.day_of_month, 1)) * g.days_in_month);
  return (
    <>
      <PageHeader title="Agents IA" back><Link href="/admin/agents/new" className="btn btn-brand !py-2 text-sm"><Plus size={16} />Créer</Link></PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {err && <p className="mb-3 text-sm" style={{ color: "var(--bad)" }}>{err}</p>}
        {!list.length && <p className="mb-4 text-sm" style={{ color: "var(--mute)" }}>Aucun agent pour l&apos;instant. Crée le premier avec le bouton « Créer ».</p>}
        <div className="flex flex-col gap-3">
          {list.map((a) => (
            <Link key={a.id} href={`/admin/agents/${a.id}`} className="card flex items-center gap-3 active:opacity-80">
              <Avatar name={a.name} url={a.avatar_url} size={52} />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{a.name}</b>
                <span className="block truncate text-sm" style={{ color: "var(--mute)" }}>{a.specialty}</span>
                <span className="block text-xs" style={{ color: "var(--mute)" }}>{a.next_at ? `Prochain : ${fmtDate(a.next_at, a.timezone)}` : "Aucune publication prévue"}</span>
              </span>
              <span className="text-right">
                <b className="block text-lg">{a.published_today}/{a.quizzes_per_day}</b>
                <span className="text-xs" style={{ color: a.status === "active" ? "var(--ok)" : "var(--mute)" }}>{STATUS_LABELS[a.status]}</span>
                {a.failed_24h > 0 && <span className="block text-xs" style={{ color: "var(--bad)" }}>{a.failed_24h} échec(s)</span>}
              </span>
            </Link>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm" style={{ color: "var(--mute)" }}><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Afficher les agents archivés</label>

        <section className="card mt-5 flex flex-col gap-3">
          <h2 className="font-bold">Consommation et limites</h2>
          <p className="text-sm" style={{ color: "var(--mute)" }}>
            Essais sur 24 h : {g.attempts_24h}/{g.daily_attempt_cap}<br />
            Jetons aujourd&apos;hui : {g.tokens_today.toLocaleString("fr-FR")}<br />
            Jetons ce mois : {g.tokens_month.toLocaleString("fr-FR")} (estimation fin de mois : {projected.toLocaleString("fr-FR")})
          </p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={g.enabled} onChange={(e) => save({ enabled: e.target.checked })} />Agents activés (décoche pour tout arrêter)</label>
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); save({ daily_attempt_cap: Number(cap), monthly_token_budget: budget ? Number(budget) : null }); }}>
            <label className="text-sm" style={{ color: "var(--mute)" }}>Plafond d&apos;essais par jour (tous les agents)<input className="field mt-1" type="number" min={1} max={2000} required value={cap} onChange={(e) => setCap(e.target.value)} /></label>
            <label className="text-sm" style={{ color: "var(--mute)" }}>Budget de jetons par mois (vide = illimité)<input className="field mt-1" type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
            <button className="btn btn-ghost">Enregistrer les limites</button>
          </form>
        </section>
      </div>
    </>
  );
}
