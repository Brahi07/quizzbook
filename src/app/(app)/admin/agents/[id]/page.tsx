"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, Pause, Play, RotateCcw, Trash2, Zap } from "lucide-react";
import AgentForm from "@/components/admin/AgentForm";
import { Avatar, EmptyState, Loading, PageHeader } from "@/components/ui";
import { confirmDialog } from "@/components/ui/Dialog";
import { DEFAULT_AGENT, STATUS_LABELS, fmtDate, setAgentBackground, uploadAgentPhoto, type AgentConfig } from "@/lib/agents";
import { publicBgUrl } from "@/lib/media";
import { supabase } from "@/lib/supabase/client";

type Stats = {
  quizzes_total: number; quizzes_today: number; questions_total: number; plays: number; likes: number; comments: number; followers: number;
  pending: number; failed_total: number; next_at: string | null; last_published_at: string | null; tokens_month: number; attempts_24h: number;
  agent: AgentConfig & { id: string; user_id: string; status: string; bg_image_path: string | null };
  profile: { name: string; avatar_url: string | null; qb_id: string; bio: string | null };
};
type Job = { id: string; status: string; scheduled_for: string; finished_at: string | null; attempts: number; error: string | null; quiz_id: string | null; topic: string | null };
type LogRow = { id: number; level: string; message: string; at: string };
const JOB_LABELS: Record<string, string> = { pending: "En attente", running: "En cours", done: "Publié", failed: "Échec", skipped: "Manqué", cancelled: "Annulé" };
const TABS = [["suivi", "Suivi"], ["historique", "Historique"], ["journal", "Journal"], ["reglages", "Réglages"]] as const;

export default function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [s, setS] = useState<Stats | null>(null);
  const [next, setNext] = useState<Job[]>([]);
  const [past, setPast] = useState<Job[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("suivi");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fatal, setFatal] = useState("");

  const load = useCallback(async () => {
    const cols = "id,status,scheduled_for,finished_at,attempts,error,quiz_id,topic";
    const [st, up, hi, lg] = await Promise.all([
      supabase.rpc("admin_agent_stats", { p_agent: id }),
      supabase.from("agent_jobs").select(cols).eq("agent_id", id).in("status", ["pending", "running"]).order("scheduled_for").limit(20).returns<Job[]>(),
      supabase.from("agent_jobs").select(cols).eq("agent_id", id).in("status", ["done", "failed", "skipped"]).order("scheduled_for", { ascending: false }).limit(50).returns<Job[]>(),
      supabase.from("agent_logs").select("id,level,message,at").eq("agent_id", id).order("id", { ascending: false }).limit(60).returns<LogRow[]>(),
    ]);
    if (st.error) return setFatal(st.error.message);
    setS(st.data as Stats); setNext(up.data ?? []); setPast(hi.data ?? []); setLogs(lg.data ?? []);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const active = next.some((j) => j.status === "running") || next.some((j) => new Date(j.scheduled_for).getTime() < Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [active, load]);

  async function call(fn: string, args: Record<string, unknown>) {
    setBusy(true); setErr("");
    const { error } = await supabase.rpc(fn, args);
    if (error) setErr(error.message);
    await load(); setBusy(false);
    return !error;
  }

  async function retire() {
    if (!(await confirmDialog({ title: "Archiver cet agent ?", message: "Il ne publiera plus. Son profil, ses quiz, les parties jouées et les statistiques sont conservés.", ok: "Archiver", danger: true }))) return;
    if (await call("admin_agent_retire", { p_agent: id })) router.replace("/admin/agents");
  }

  if (fatal) return <><PageHeader title="Agent" back /><EmptyState icon={<Bot size={30} />} title="Impossible d'afficher cet agent" text={fatal} /></>;
  if (!s) return <Loading />;
  const a = s.agent, tz = a.timezone;
  const retired = a.status === "retired";
  const tiles: [string, string | number][] = [
    ["Quiz publiés", s.quizzes_total], ["Aujourd'hui", `${s.quizzes_today}/${a.quizzes_per_day}`], ["Questions", s.questions_total],
    ["Parties jouées", s.plays], ["J'aime", s.likes], ["Commentaires", s.comments],
    ["Abonnés", s.followers], ["En attente", s.pending], ["Échecs", s.failed_total],
  ];
  const initial: AgentConfig = {
    ...DEFAULT_AGENT, ...a, name: s.profile.name, bio: s.profile.bio ?? "", handle: s.profile.qb_id.replace(/^QB-/, ""),
    window_start: a.window_start.slice(0, 5), window_end: a.window_end.slice(0, 5),
    fixed_times: a.fixed_times.length ? a.fixed_times : DEFAULT_AGENT.fixed_times,
  };

  return (
    <>
      <PageHeader title={s.profile.name} back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex items-center gap-3">
          <Avatar name={s.profile.name} url={s.profile.avatar_url} size={64} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{a.specialty}</p>
            <p className="text-sm" style={{ color: a.status === "active" ? "var(--ok)" : "var(--mute)" }}>{STATUS_LABELS[a.status]}</p>
            <Link href={`/u/${a.user_id}`} className="text-sm underline" style={{ color: "var(--brand-ink)" }}>Voir le profil public</Link>
          </div>
        </div>
        {!retired && (
          <div className="mt-3 flex gap-2">
            <button className="btn btn-brand flex-1 text-sm" disabled={busy || a.status !== "active"} onClick={() => call("admin_agent_run_now", { p_agent: id })}><Zap size={16} />Publier maintenant</button>
            <button className="btn btn-ghost text-sm" disabled={busy} onClick={() => call("admin_agent_set_status", { p_agent: id, p_status: a.status === "active" ? "paused" : "active" })}>
              {a.status === "active" ? <><Pause size={16} />Suspendre</> : <><Play size={16} />Réactiver</>}
            </button>
          </div>
        )}
        {err && <p role="alert" className="mt-2 text-sm" style={{ color: "var(--bad)" }}>{err}</p>}

        <div className="mt-4 grid grid-cols-4 gap-1">
          {TABS.filter(([k]) => !(retired && k === "reglages")).map(([k, l]) => <button key={k} aria-pressed={tab === k} className={`btn min-w-0 !px-1 text-xs ${tab === k ? "btn-brand" : "btn-ghost"}`} onClick={() => setTab(k)}>{l}</button>)}
        </div>

        {tab === "suivi" && (
          <div className="mt-3 flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">{tiles.map(([l, v]) => <div key={l} className="card !p-3 text-center"><b className="block text-lg">{v}</b><span className="text-xs" style={{ color: "var(--mute)" }}>{l}</span></div>)}</div>
            <p className="text-sm" style={{ color: "var(--mute)" }}>
              Dernière publication : {fmtDate(s.last_published_at, tz)}<br />Essais IA sur 24 h : {s.attempts_24h}/{a.max_attempts_per_day}<br />Jetons ce mois : {s.tokens_month.toLocaleString("fr-FR")}
            </p>
            <h2 className="font-bold">Prochaines publications</h2>
            {!next.length && <p className="text-sm" style={{ color: "var(--mute)" }}>Rien de prévu pour aujourd&apos;hui. Le calendrier du lendemain est créé à minuit.</p>}
            {next.map((j) => (
              <div key={j.id} className="card flex items-center gap-2 !p-3">
                <span className="min-w-0 flex-1"><b className="block text-sm">{fmtDate(j.scheduled_for, tz)}</b><span className="block break-words text-xs" style={{ color: "var(--mute)" }}>{JOB_LABELS[j.status]}{j.error ? ` · ${j.error}` : ""}</span></span>
                {j.status === "pending" && <button className="btn btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => call("admin_job_cancel", { p_job: j.id })}>Annuler</button>}
              </div>
            ))}
          </div>
        )}

        {tab === "historique" && (
          <div className="mt-3 flex flex-col gap-2">
            {!past.length && <p className="text-sm" style={{ color: "var(--mute)" }}>Aucune publication pour l&apos;instant.</p>}
            {past.map((j) => (
              <div key={j.id} className="card flex items-center gap-2 !p-3">
                <span className="min-w-0 flex-1">
                  <b className="block break-words text-sm">{j.topic ?? JOB_LABELS[j.status]}</b>
                  <span className="block break-words text-xs" style={{ color: j.status === "failed" ? "var(--bad)" : "var(--mute)" }}>{fmtDate(j.finished_at ?? j.scheduled_for, tz)} · {JOB_LABELS[j.status]}{j.error ? ` · ${j.error}` : ""}</span>
                </span>
                {j.quiz_id && <Link className="btn btn-ghost !py-1.5 text-xs" href={`/quiz/${j.quiz_id}`}>Voir</Link>}
                {!retired && j.status !== "done" && <button className="icon-btn" aria-label="Réessayer" disabled={busy} onClick={() => call("admin_job_retry", { p_job: j.id })}><RotateCcw size={16} /></button>}
              </div>
            ))}
          </div>
        )}

        {tab === "journal" && (
          <ul className="mt-3 flex flex-col gap-2">
            {logs.map((l) => <li key={l.id} className="break-words text-sm"><span className="text-xs" style={{ color: "var(--mute)" }}>{fmtDate(l.at, tz)} </span><span style={{ color: l.level === "error" ? "var(--bad)" : l.level === "warn" ? "var(--accent)" : "var(--ink)" }}>{l.message}</span></li>)}
          </ul>
        )}

        {tab === "reglages" && !retired && (
          <div className="mt-3">
            <AgentForm key={a.id} initial={initial} photoUrl={s.profile.avatar_url} backgroundUrl={publicBgUrl(a.bg_image_path)} submitLabel="Enregistrer" onSubmit={async (c, photo, background) => {
              const p: Record<string, unknown> = { ...c };
              if (c.handle === s.profile.qb_id.replace(/^QB-/, "")) delete p.handle;
              const { error } = await supabase.rpc("admin_agent_update", { p_agent: id, p });
              if (error) throw new Error(error.message);
              if (photo) await uploadAgentPhoto(id, a.user_id, photo);
              if (background !== undefined) await setAgentBackground(id, a.user_id, background);
              await load();
            }} />
            <button className="btn btn-danger mt-4 w-full" disabled={busy} onClick={retire}><Trash2 size={16} />Archiver l&apos;agent</button>
          </div>
        )}
      </div>
    </>
  );
}
