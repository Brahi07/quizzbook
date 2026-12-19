"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Globe, Lock, Play, Send, Share2, Trash2, UserPlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { getUid } from "@/lib/session";
import { play } from "@/lib/sounds";
import { themeStyle } from "@/lib/quiz-themes";
import { CH_COLS, type Challenge, PHASE_LABEL, type Row, fmtDate, fmtDuration, phase } from "@/lib/challenges";
import UserSearch, { type FoundUser } from "@/components/UserSearch";
import ShareToChat from "@/components/ShareToChat";
import { alertDialog, confirmDialog } from "@/components/ui/Dialog";
import { Avatar, Loading, PageHeader } from "@/components/ui";

type State = { status: "invited" | "accepted" | "declined" | null; attempts_used: number };

export default function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  const [c, setC] = useState<Challenge | null>(null);
  const [state, setState] = useState<State>({ status: null, attempts_used: 0 });
  const [board, setBoard] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(""); const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [picked, setPicked] = useState<FoundUser[]>([]);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const uid = await getUid(); setMe(uid);
    const { data, error: e1 } = await supabase.from("challenges").select(CH_COLS).eq("id", id).maybeSingle<Challenge>();
    if (e1) setError(e1.message);
    setC(data ?? null); setLoading(false);
    if (!data) return;
    const [st, lb] = await Promise.all([supabase.rpc("my_challenge_state", { p_challenge: id }), supabase.rpc("challenge_leaderboard", { p_challenge: id })]);
    if (st.data) setState(st.data as State);
    const rows = (lb.data as Row[]) ?? [];
    setBoard(rows);
    // Défi terminé auquel j'ai participé : son de réussite (1re place) ou de fin, une seule fois par défi.
    const mine = uid ? rows.find((r) => r.user_id === uid) : undefined;
    if (mine && phase(data) === "ended") {
      try { const k = `qb-chsound:${id}`; if (!localStorage.getItem(k)) { localStorage.setItem(k, "1"); play(mine.rank === 1 ? "challenge_win" : "challenge_lose"); } } catch { /* stockage indisponible */ }
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function rpc(name: string, args: Record<string, unknown>, after?: () => void) {
    setBusy(true); setError(""); setMsg("");
    const { error } = await supabase.rpc(name, args);
    setBusy(false);
    if (error) return setError(error.message);
    after?.(); await load();
  }

  async function playNow() {
    setBusy(true); setError("");
    const { data, error } = await supabase.rpc("start_challenge_attempt", { p_challenge: id });
    setBusy(false);
    if (error) return setError(error.message);
    router.push(`/quiz/${c!.quiz_id}?attempt=${data as string}&challenge=${id}`);
  }

  async function invite() {
    if (!picked.length) return;
    setBusy(true); setError("");
    const { data, error } = await supabase.rpc("invite_to_challenge", { p_challenge: id, p_users: picked.map((p) => p.id) });
    setBusy(false);
    if (error) return setError(error.message);
    setMsg(`${data as number} invitation(s) envoyée(s).`); setPicked([]); setInviting(false);
  }

  async function share() {
    const url = `${location.origin}/defis/${id}`;
    try { if (navigator.share) await navigator.share({ title: c!.title, text: "Relève mon défi sur QuizzBook !", url }); else { await navigator.clipboard.writeText(url); await alertDialog("Lien copié !"); } } catch { /* partage annulé */ }
  }

  async function remove() {
    if (!(await confirmDialog({ title: "Supprimer ce défi ?", message: "Le classement sera supprimé aussi.", ok: "Supprimer", danger: true }))) return;
    const { error } = await supabase.from("challenges").delete().eq("id", id);
    if (error) return setError(error.message);
    router.replace("/defis");
  }

  if (loading) return <><PageHeader title="Défi" back /><Loading /></>;
  if (!c) return <><PageHeader title="Défi" back /><div className="p-8 text-center text-sm" style={{ color: "var(--mute)" }}>{error || "Défi introuvable. S'il est sur invitation, demande à son créateur de t'inviter."}</div></>;

  const ph = phase(c);
  const isOwner = c.creator_id === me;
  const left = c.max_attempts - state.attempts_used;
  const canPlay = ph === "live" && left > 0 && (c.visibility === "public" || isOwner || state.status === "invited" || state.status === "accepted");
  const canInvite = isOwner || state.status === "accepted";

  return (
    <>
      <PageHeader title="Défi" back>
        <button className="icon-btn" onClick={share} aria-label="Partager"><Share2 size={20} /></button>
        <button className="icon-btn" onClick={() => setSending(true)} aria-label="Envoyer dans un chat"><Send size={20} /></button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-8">
        <div className="card" style={themeStyle(c.quizzes?.theme)}>
          <div className="flex items-start gap-2"><h2 className="min-w-0 flex-1 break-words text-xl font-extrabold leading-snug">{c.title}</h2><span className={`chip shrink-0 ${ph === "live" ? "chip-brand" : ""}`}>{PHASE_LABEL[ph]}</span></div>
          {c.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.description}</p>}
          <p className="mt-2 text-sm" style={{ color: "var(--mute)" }}>Quiz : <b style={{ color: "var(--ink)" }}>{c.quizzes?.title ?? "indisponible"}</b> ({c.quizzes?.question_count ?? "?"} questions)</p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs" style={{ color: "var(--mute)" }}>
            <span className="inline-flex items-center gap-1">{c.visibility === "public" ? <Globe size={13} /> : <Lock size={13} />}{c.visibility === "public" ? "Public" : "Sur invitation"}</span>
            <span>Par {c.profiles?.username ?? "?"}</span>
            <span>{c.participant_count} participant{c.participant_count > 1 ? "s" : ""}</span>
            <span>Début : {fmtDate(c.starts_at)}</span>
            <span>{c.ends_at ? `Fin : ${fmtDate(c.ends_at)}` : "Sans date limite"}</span>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {state.status === "invited" && (
            <div className="card flex items-center gap-2"><p className="flex-1 text-sm font-semibold">Tu es invité à ce défi.</p>
              <button className="btn btn-brand !min-h-9" disabled={busy} onClick={() => rpc("respond_challenge", { p_challenge: id, p_accept: true })}>Accepter</button>
              <button className="btn btn-ghost !min-h-9" disabled={busy} onClick={() => rpc("respond_challenge", { p_challenge: id, p_accept: false })}>Refuser</button></div>
          )}
          {state.status === "declined" && <p className="text-sm" style={{ color: "var(--mute)" }}>Tu as refusé ce défi. <button className="underline" onClick={() => rpc("join_challenge", { p_challenge: id })}>Rejoindre quand même</button></p>}
          {canPlay && <button className="btn btn-brand" disabled={busy} onClick={playNow}><Play size={18} />{state.attempts_used ? "Rejouer le défi" : "Jouer le défi"} · {left} tentative{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""}</button>}
          {ph === "live" && left <= 0 && <p className="text-sm" style={{ color: "var(--mute)" }}>Tu as utilisé toutes tes tentatives.</p>}
          {ph === "upcoming" && <p className="text-sm" style={{ color: "var(--mute)" }}>Ce défi commence le {fmtDate(c.starts_at)}.</p>}
          {ph === "ended" && <p className="text-sm" style={{ color: "var(--mute)" }}>Ce défi est terminé : voici le classement final.</p>}
          {c.visibility === "public" && state.status === null && ph !== "ended" && <button className="btn btn-ghost" disabled={busy} onClick={() => rpc("join_challenge", { p_challenge: id })}>Rejoindre le défi</button>}
          {canInvite && ph !== "ended" && <button className="btn btn-ghost" onClick={() => setInviting((v) => !v)}><UserPlus size={18} />Inviter des joueurs</button>}
        </div>

        {inviting && (
          <div className="card mt-3 flex flex-col gap-2">
            <UserSearch onPick={(u) => { if (u.id !== me && !picked.some((p) => p.id === u.id)) setPicked([...picked, u]); }} />
            {picked.length > 0 && <div className="flex flex-wrap gap-1.5">{picked.map((p) => <span key={p.id} className="chip chip-brand gap-1">{p.username}<button onClick={() => setPicked(picked.filter((x) => x.id !== p.id))} aria-label={`Retirer ${p.username}`}><X size={12} /></button></span>)}</div>}
            <button className="btn btn-brand" disabled={busy || !picked.length} onClick={invite}>Envoyer {picked.length || ""} invitation{picked.length > 1 ? "s" : ""}</button>
          </div>
        )}
        {error && <p className="mt-3 text-sm font-semibold" style={{ color: "var(--bad)" }}>{error}</p>}
        {msg && <p className="mt-3 text-sm font-semibold" style={{ color: "var(--ok)" }}>{msg}</p>}

        <h3 className="mb-2 mt-6 flex items-center gap-2 font-bold"><Crown size={18} style={{ color: "var(--brand-ink)" }} />Classement</h3>
        {board.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Personne n&apos;a encore terminé ce défi. Sois le premier !</p> : (
          <ol className="flex flex-col gap-1.5">
            {board.map((r) => (
              <li key={r.user_id} className="card flex items-center gap-3 !p-2.5" style={r.user_id === me ? { borderColor: "var(--brand)" } : undefined}>
                <span className="w-7 text-center font-extrabold tabular-nums" style={{ color: r.rank <= 3 ? "var(--brand-ink)" : "var(--mute)" }}>{r.rank}</span>
                <Avatar name={r.username} url={r.avatar_url} size={34} />
                <span className="min-w-0 flex-1 truncate font-semibold">{r.username}{r.user_id === me && " (toi)"}</span>
                <span className="text-right text-sm"><b>{r.best_score}/{r.total}</b><span className="block text-xs" style={{ color: "var(--mute)" }}>{fmtDuration(r.best_time_ms)}</span></span>
              </li>
            ))}
          </ol>
        )}
        {isOwner && <button className="btn btn-danger mt-8 w-full" onClick={remove}><Trash2 size={18} />Supprimer le défi</button>}
      </div>
      {sending && <ShareToChat kind="challenge" id={id} title={c.title} onClose={() => setSending(false)} />}
    </>
  );
}
