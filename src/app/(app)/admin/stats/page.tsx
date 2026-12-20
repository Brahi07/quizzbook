"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Lock, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { EmptyState, Loading, PageHeader } from "@/components/ui";
import { Chart, Spark } from "@/components/admin/charts";

type Day = {
  d: string; visits: number; members: number; installs: number; quiz_plays: number; challenge_plays: number;
  quizzes: number; challenges: number; statuses: number; signups: number; messages: number; likes: number;
};
type Key = Exclude<keyof Day, "d">;
type Stats = {
  days: number; tracking_since: string | null; series: Day[];
  totals: { users: number; installs: number; visits: number; quizzes: number; challenges: number; quiz_plays: number; challenge_plays: number; statuses: number; messages: number; likes: number };
  top_quizzes: { id: string; title: string; plays: number }[];
};

const FETCH_DAYS = 90; // 180 jours de série : permet 7 / 30 / 90 jours et la période précédente sans nouvel appel
const PERIODS = [7, 30, 90] as const;
const BRAND = "var(--brand)", INK = "var(--ink)", SLATE = "#64748B", AMBER = "#E0A100";
const sum = (a: Day[], k: Key) => a.reduce((t, r) => t + r[k], 0);
const fr = (n: number) => n.toLocaleString("fr-FR");

const KPIS: { key: Key; label: string; total?: keyof Stats["totals"]; color: string }[] = [
  { key: "visits", label: "Visites", total: "visits", color: BRAND },
  { key: "installs", label: "Installations PWA", total: "installs", color: BRAND },
  { key: "quiz_plays", label: "Quiz joués", total: "quiz_plays", color: INK },
  { key: "challenge_plays", label: "Défis joués", total: "challenge_plays", color: INK },
  { key: "quizzes", label: "Quiz publiés", total: "quizzes", color: BRAND },
  { key: "challenges", label: "Défis créés", total: "challenges", color: BRAND },
  { key: "statuses", label: "Statuts publiés", total: "statuses", color: INK },
  { key: "signups", label: "Inscriptions", total: "users", color: INK },
];

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev === 0 && cur === 0) return <span className="text-xs" style={{ color: "var(--mute)" }}>—</span>;
  if (prev === 0) return <span className="text-xs font-semibold" style={{ color: "var(--ok)" }}>nouveau</span>;
  const p = Math.round(((cur - prev) / prev) * 100);
  const up = p >= 0;
  return <span className="text-xs font-semibold tabular-nums" style={{ color: p === 0 ? "var(--mute)" : up ? "var(--ok)" : "var(--bad)" }}>{up ? "▲" : "▼"} {Math.abs(p)} %</span>;
}

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="card mb-4">
      <h2 className="text-[15px] font-bold">{title}</h2>
      {sub && <p className="mb-3 mt-0.5 text-xs" style={{ color: "var(--mute)" }}>{sub}</p>}
      {!sub && <div className="mb-3" />}
      {children}
    </section>
  );
}

export default function StatsPage() {
  const [ok, setOk] = useState<boolean | null>(null);
  const [data, setData] = useState<Stats | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(30);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("admin_stats", { p_days: FETCH_DAYS });
    setBusy(false);
    if (error) return setErr("Impossible de charger les statistiques.");
    setData(data as Stats);
  }, []);
  useEffect(() => {
    supabase.rpc("is_admin").then(({ data }) => { setOk(!!data); if (data) load(); });
  }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const s = data.series;
    const cur = s.slice(-period), prev = s.slice(-2 * period, -period);
    return { s, cur, prev, labels: cur.map((r) => r.d), today: s[s.length - 1], last7: s.slice(-7), last30: s.slice(-30) };
  }, [data, period]);

  function exportCsv() {
    if (!data) return;
    const cols: Key[] = ["visits", "members", "installs", "quiz_plays", "challenge_plays", "quizzes", "challenges", "statuses", "signups", "messages", "likes"];
    const csv = ["date," + cols.join(","), ...data.series.map((r) => [r.d, ...cols.map((c) => r[c])].join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `quizzbook-statistiques-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  }

  if (ok === null) return <Loading />;
  if (!ok) return <><PageHeader title="Statistiques" back /><EmptyState icon={<Lock size={30} />} title="Accès réservé" text="Cet espace est réservé à l'administrateur."><Link href="/" className="btn btn-ghost">Retour</Link></EmptyState></>;

  return (
    <>
      <PageHeader title="Statistiques" back>
        <button className="icon-btn" onClick={load} disabled={busy} aria-label="Actualiser"><RefreshCw size={20} className={busy ? "animate-spin" : ""} /></button>
        <button className="icon-btn" onClick={exportCsv} disabled={!data} aria-label="Exporter en CSV" title="Exporter en CSV"><Download size={20} /></button>
      </PageHeader>
      {!data || !view ? (err ? <EmptyState title="Erreur" text={err}><button className="btn btn-brand" onClick={load}>Réessayer</button></EmptyState> : <Loading />) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div role="tablist" aria-label="Période" className="mb-4 flex gap-1 rounded-xl p-1" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>
            {PERIODS.map((p) => (
              <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)} className="min-h-9 flex-1 rounded-lg text-sm font-semibold"
                style={period === p ? { background: "var(--brand)", color: "var(--on-brand)" } : { color: "var(--mute)" }}>{p} jours</button>
            ))}
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3">
            {KPIS.map((k) => {
              const cur = sum(view.cur, k.key), prev = sum(view.prev, k.key);
              return (
                <div key={k.key} className="card !p-3">
                  <p className="text-xs font-medium" style={{ color: "var(--mute)" }}>{k.label}</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums leading-none">{fr(cur)}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <Delta cur={cur} prev={prev} />
                    <Spark values={view.cur.map((r) => r[k.key])} color={k.color === INK ? SLATE : BRAND} />
                  </div>
                  {k.total && <p className="mt-1.5 text-[11px]" style={{ color: "var(--mute)" }}>Total : {fr(data.totals[k.total])}</p>}
                </div>
              );
            })}
          </div>
          <p className="-mt-2 mb-4 text-[11px]" style={{ color: "var(--mute)" }}>Les pourcentages comparent les {period} derniers jours aux {period} jours précédents.</p>

          <Panel title="Visites" sub="Appareils distincts par jour (un appareil = une visite par jour).">
            <div className="mb-4 grid grid-cols-3 gap-2 text-center">
              {[["Aujourd'hui", view.today.visits], ["7 jours", sum(view.last7, "visits")], ["30 jours", sum(view.last30, "visits")]].map(([l, v]) => (
                <div key={l} className="rounded-lg py-2" style={{ background: "var(--bg)", border: "1px solid var(--line)" }}>
                  <p className="text-lg font-extrabold tabular-nums">{fr(v as number)}</p><p className="text-[11px]" style={{ color: "var(--mute)" }}>{l}</p>
                </div>
              ))}
            </div>
            <Chart title="Visites par jour" labels={view.labels} height={230} series={[
              { name: "Visites", color: BRAND, values: view.cur.map((r) => r.visits) },
              { name: "Dont membres connectés", color: SLATE, values: view.cur.map((r) => r.members), dashed: true },
            ]} />
            {data.tracking_since
              ? <p className="mt-3 text-[11px]" style={{ color: "var(--mute)" }}>Suivi des visites actif depuis le {new Date(`${data.tracking_since}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} : avant cette date, les valeurs sont à 0.</p>
              : <p className="mt-3 text-[11px]" style={{ color: "var(--mute)" }}>Le suivi des visites vient d&apos;être activé : les premières données apparaîtront à partir de la prochaine ouverture de l&apos;application.</p>}
          </Panel>

          <Panel title="Quiz et défis joués" sub="Parties terminées, par jour.">
            <Chart title="Quiz et défis joués par jour" labels={view.labels} height={240} series={[
              { name: "Quiz joués", color: BRAND, values: view.cur.map((r) => r.quiz_plays) },
              { name: "Défis joués", color: INK, values: view.cur.map((r) => r.challenge_plays) },
            ]} />
          </Panel>

          <Panel title="Installations de la PWA" sub="Nouvelles installations par jour (événement d'installation, ou premier lancement en mode application).">
            <Chart kind="bars" title="Installations par jour" labels={view.labels} height={190} series={[{ name: "Installations", color: BRAND, values: view.cur.map((r) => r.installs) }]} />
            <p className="mt-3 text-[11px]" style={{ color: "var(--mute)" }}>{fr(data.totals.installs)} appareil{data.totals.installs > 1 ? "s" : ""} au total. Un appareil n&apos;est compté qu&apos;une fois.</p>
          </Panel>

          <Panel title="Contenus publiés" sub="Quiz publiés, défis créés et statuts, par jour.">
            <Chart kind="bars" title="Contenus publiés par jour" labels={view.labels} height={220} series={[
              { name: "Quiz publiés", color: BRAND, values: view.cur.map((r) => r.quizzes) },
              { name: "Défis créés", color: INK, values: view.cur.map((r) => r.challenges) },
              { name: "Statuts", color: AMBER, values: view.cur.map((r) => r.statuses) },
            ]} />
          </Panel>

          <Panel title="Croissance et engagement" sub="Inscriptions, messages envoyés et likes.">
            <Chart title="Inscriptions, messages et likes par jour" labels={view.labels} height={220} series={[
              { name: "Inscriptions", color: BRAND, values: view.cur.map((r) => r.signups) },
              { name: "Messages", color: INK, values: view.cur.map((r) => r.messages) },
              { name: "Likes", color: AMBER, values: view.cur.map((r) => r.likes) },
            ]} />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]" style={{ color: "var(--mute)" }}>
              <p><b className="block text-base tabular-nums" style={{ color: "var(--ink)" }}>{fr(data.totals.users)}</b>membres</p>
              <p><b className="block text-base tabular-nums" style={{ color: "var(--ink)" }}>{fr(data.totals.messages)}</b>messages</p>
              <p><b className="block text-base tabular-nums" style={{ color: "var(--ink)" }}>{fr(data.totals.likes)}</b>likes</p>
            </div>
          </Panel>

          <Panel title="Quiz les plus joués" sub={`Sur les ${FETCH_DAYS} derniers jours.`}>
            {data.top_quizzes.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Aucune partie terminée sur la période.</p> : (
              <ol className="flex flex-col gap-3">
                {data.top_quizzes.map((q, i) => (
                  <li key={q.id}>
                    <Link href={`/quiz/${q.id}`} className="block">
                      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate"><b className="mr-1.5" style={{ color: "var(--mute)" }}>{i + 1}.</b>{q.title}</span><b className="tabular-nums">{fr(q.plays)}</b></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--line)" }}><div className="h-full rounded-full" style={{ width: `${(q.plays / data.top_quizzes[0].plays) * 100}%`, background: "var(--brand)" }} /></div>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
