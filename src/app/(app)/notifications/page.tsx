"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCircle2, Heart, MessageCircle, Play, Send, Smile, Swords, Trash2, Trophy, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { onNotifActivity, refreshNotifs } from "@/lib/live";
import { confirmDialog } from "@/components/ui/Dialog";
import { Avatar, EmptyState, Loading, PageHeader } from "@/components/ui";

type Actor = { id: string; username: string; avatar_url: string | null };
type Row = {
  group_key: string; type: string; quiz_id: string | null; challenge_id: string | null; status_id: string | null;
  unread: boolean; n: number; last_at: string; actors: Actor[] | null; actor_total: number;
  quiz_title: string | null; challenge_title: string | null;
};
const PAGE = 30;

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/** « Ibrahim, Moussa et 2 autres » — regroupe les actions similaires en une seule ligne. */
function who(actors: Actor[], total: number) {
  const names = actors.map((a) => a.username);
  if (total <= 1) return { text: names[0] ?? "Quelqu'un", plural: false };
  if (total === 2) return { text: `${names[0]} et ${names[1] ?? "1 autre"}`, plural: true };
  if (total === 3) return { text: `${names[0]}, ${names[1]} et ${names[2] ?? "1 autre"}`, plural: true };
  return { text: `${names[0]}, ${names[1]} et ${total - 2} autres`, plural: true };
}

function describe(r: Row): { icon: React.ReactNode; body: React.ReactNode; href: string; success?: boolean } {
  const quiz = r.quiz_title ? <b>« {r.quiz_title} »</b> : <b>votre quiz</b>;
  const chal = r.challenge_title ? <b>« {r.challenge_title} »</b> : <b>un défi</b>;
  const actors = r.actors ?? [];
  const w = who(actors, r.actor_total);
  const name = <b>{w.text}</b>;
  const quizHref = r.quiz_id ? `/quiz/${r.quiz_id}` : "/";
  const chalHref = r.challenge_id ? `/defis/${r.challenge_id}` : "/defis";
  switch (r.type) {
    case "like": return { icon: <Heart size={14} />, body: <>{name} {w.plural ? "ont" : "a"} aimé votre quiz {quiz}.</>, href: quizHref };
    case "comment": return { icon: <MessageCircle size={14} />, body: <>{name} {w.plural ? "ont" : "a"} commenté votre quiz {quiz}{r.n > 1 ? ` (${r.n} commentaires)` : ""}.</>, href: quizHref };
    case "follow": return { icon: <UserPlus size={14} />, body: <>{name} {w.plural ? "ont commencé" : "a commencé"} à vous suivre.</>, href: actors[0] ? `/u/${actors[0].id}` : "/profile" };
    case "reaction": return { icon: <Smile size={14} />, body: <>{name} {w.plural ? "ont" : "a"} réagi à votre statut.</>, href: "/" };
    case "play": return { icon: <Play size={14} />, body: <>{name} {w.plural ? "ont" : "a"} joué à votre quiz {quiz}{r.n > actors.length && r.actor_total <= 1 ? ` (${r.n} fois)` : ""}.</>, href: quizHref };
    case "share":
      return r.challenge_id
        ? { icon: <Send size={14} />, body: <>{name} {w.plural ? "ont" : "a"} partagé votre défi {chal}.</>, href: chalHref }
        : { icon: <Send size={14} />, body: <>{name} {w.plural ? "ont" : "a"} partagé votre quiz {quiz}.</>, href: quizHref };
    case "challenge_invite": return { icon: <Swords size={14} />, body: <>{name} {w.plural ? "vous ont invité" : "vous a invité"} au défi {chal}.</>, href: chalHref };
    case "quiz_published": return { icon: <CheckCircle2 size={14} />, body: <>Votre quiz {quiz} a été publié avec succès.</>, href: quizHref, success: true };
    case "challenge_created": return { icon: <Trophy size={14} />, body: <>Votre défi {chal} a été créé avec succès.</>, href: chalHref, success: true };
    default: return { icon: <Bell size={14} />, body: <>Nouvelle notification.</>, href: "/" };
  }
}

export default function NotificationsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const marked = useRef(false);

  const load = useCallback(async (before?: string) => {
    const { data, error } = await supabase.rpc("list_notifications", { p_limit: PAGE, p_before: before ?? null });
    if (error) { setError("Impossible de charger les notifications."); setRows((r) => r ?? []); return; }
    const list = (data ?? []) as Row[];
    setError(""); setMore(list.length === PAGE);
    setRows((prev) => (before && prev ? [...prev, ...list] : list));
  }, []);

  // Ouverture : on charge, puis tout est marqué comme vu (les lignes restent surlignées pendant la visite).
  useEffect(() => {
    load().then(async () => {
      if (marked.current) return; marked.current = true;
      await supabase.rpc("mark_notifications_read", { p_keys: null }); refreshNotifs();
    });
    // Nouvelle notification pendant la visite : on recharge (elle est lue aussitôt).
    return onNotifActivity(() => { load().then(async () => { await supabase.rpc("mark_notifications_read", { p_keys: null }); refreshNotifs(); }); });
  }, [load]);

  async function clearAll() {
    if (!(await confirmDialog({ title: "Effacer toutes les notifications ?", ok: "Effacer", danger: true }))) return;
    setBusy(true);
    const { error } = await supabase.from("notifications").delete().not("id", "is", null);
    setBusy(false);
    if (error) return setError("Suppression impossible.");
    setRows([]); setMore(false); refreshNotifs();
  }

  return (
    <>
      <PageHeader title="Notifications" back>
        {rows && rows.length > 0 && (
          <button className="icon-btn" disabled={busy} onClick={clearAll} aria-label="Tout effacer" title="Tout effacer"><Trash2 size={20} /></button>
        )}
      </PageHeader>
      {rows === null ? <Loading /> : rows.length === 0 ? (
        <EmptyState icon={<Bell size={30} />} title="Aucune notification" text={error || "Les likes, abonnements, partages et réussites apparaîtront ici."} />
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {error && <li className="px-4 py-2 text-sm" style={{ color: "var(--bad)" }}>{error}</li>}
          {rows.map((r) => {
            const d = describe(r);
            const a = r.actors?.[0];
            return (
              <li key={`${r.group_key}:${r.unread}`}>
                <button onClick={() => router.push(d.href)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-[var(--card)]"
                  style={{ borderBottom: "1px solid var(--line)", background: r.unread ? "var(--brand-soft)" : undefined }}>
                  <span className="relative shrink-0">
                    {a ? <Avatar name={a.username} url={a.avatar_url} size={44} /> : (
                      <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Bell size={20} /></span>
                    )}
                    <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full" style={{ background: d.success ? "var(--ok)" : "var(--brand)", color: "var(--on-brand)", border: "2px solid var(--bg)" }}>{d.icon}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] leading-snug">{d.body}</span>
                    <span className="mt-0.5 block text-xs" style={{ color: "var(--mute)" }}>{ago(r.last_at)}</span>
                  </span>
                  {r.unread && <span aria-label="Non vue" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: "var(--bad)" }} />}
                </button>
              </li>
            );
          })}
          {more && (
            <li className="p-4"><button className="btn btn-ghost w-full" onClick={() => load(rows[rows.length - 1].last_at)}>Voir plus</button></li>
          )}
        </ul>
      )}
    </>
  );
}
