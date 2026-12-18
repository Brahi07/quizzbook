"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, ExternalLink, Play, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { StatusRow } from "@/lib/types";
import { confirmDialog } from "@/components/ui/Dialog";

export type Group = { userId: string; username: string; items: StatusRow[] };
const EMOJIS = ["❤️", "😂", "😮", "👏", "🔥"];
const DURATION = 5000;

export default function StoryViewer({ groups, startGroup, meId, onClose, onSeen }: {
  groups: Group[]; startGroup: number; meId: string; onClose: () => void; onSeen: (id: string) => void;
}) {
  const router = useRouter();
  const [g, setG] = useState(startGroup);
  const [s, setS] = useState(0);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [viewers, setViewers] = useState<{ viewer_id: string; username: string }[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [sent, setSent] = useState("");
  const [vp, setVp] = useState(0);
  const [paused, setPaused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const group = groups[g];
  const item = group?.items[s];
  const mine = item?.user_id === meId;

  const next = useCallback(() => {
    if (s < group.items.length - 1) setS(s + 1);
    else if (g < groups.length - 1) { setG(g + 1); setS(0); }
    else onClose();
  }, [s, g, group, groups.length, onClose]);
  const prev = () => {
    if (s > 0) setS(s - 1);
    else if (g > 0) { setG(g - 1); setS(groups[g - 1].items.length - 1); }
  };

  // Chargement du média (URL signée : la lecture est autorisée par la règle de visibilité côté serveur)
  useEffect(() => {
    setMediaUrl(null); setVp(0); setShowViewers(false); setSent("");
    if (!item) return;
    let alive = true;
    if (item.media_path) {
      supabase.storage.from("statuses").createSignedUrl(item.media_path, 3600).then(({ data }) => { if (alive) setMediaUrl(data?.signedUrl ?? null); });
    }
    if (item.user_id !== meId) {
      supabase.from("status_views").insert({ status_id: item.id, viewer_id: meId }).then(() => onSeen(item.id));
    } else {
      supabase.from("status_views").select("viewer_id,profiles:viewer_id(username)").eq("status_id", item.id)
        .then(({ data }) => { if (alive) setViewers((data ?? []).map((v) => ({ viewer_id: v.viewer_id, username: (v.profiles as unknown as { username: string } | null)?.username ?? "?" }))); });
    }
    return () => { alive = false; };
  }, [item, meId, onSeen]);

  // Avance automatique (les vidéos avancent à leur fin)
  useEffect(() => {
    if (!item || item.kind === "video" || showViewers || paused) return;
    timer.current = setTimeout(next, DURATION);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [item, next, showViewers, paused]);

  async function react(emoji: string) {
    if (!item) return;
    const { error } = await supabase.from("status_reactions").upsert({ status_id: item.id, user_id: meId, emoji });
    setSent(error ? "Réaction impossible" : `${emoji} envoyé`);
  }

  async function remove() {
    if (!item) return;
    setPaused(true);
    const sure = await confirmDialog({ title: "Supprimer ce statut ?", ok: "Supprimer", danger: true });
    setPaused(false);
    if (!sure) return;
    if (item.media_path) await supabase.storage.from("statuses").remove([item.media_path]);
    await supabase.from("statuses").delete().eq("id", item.id);
    onClose();
  }

  if (!item) return null;
  const domain = item.link_url ? (() => { try { return new URL(item.link_url).hostname; } catch { return item.link_url; } })() : "";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-label={`Statut de ${group.username}`}>
      <div className="absolute inset-x-0 top-0 z-20 p-3" style={{ background: "linear-gradient(#000a, transparent)" }}>
        <div className="flex gap-1">
          {group.items.map((it, i) => (
            <div key={it.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              {i < s ? <div className="h-full w-full bg-white" />
                : i === s ? (it.kind === "video" ? <div className="h-full bg-white" style={{ width: `${vp}%` }} />
                  : <div key={it.id} className="h-full bg-white" style={{ animation: `grow ${DURATION}ms linear forwards`, animationPlayState: showViewers || paused ? "paused" : "running" }} />) : null}
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-white/20 font-bold">{group.username[0].toUpperCase()}</span>
          <div className="flex-1"><p className="text-sm font-semibold leading-tight">{mine ? "Mon statut" : group.username}</p>
            <p className="text-[11px] opacity-70">{new Date(item.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p></div>
          {mine && <button onClick={remove} className="p-2" aria-label="Supprimer"><Trash2 size={20} /></button>}
          <button onClick={onClose} className="p-2" aria-label="Fermer"><X size={24} /></button>
        </div>
      </div>

      <div className="relative flex-1" style={{ background: item.kind === "text" || item.kind === "link" || item.kind === "quiz" ? item.bg_color : "#000" }}>
        {item.kind === "text" && <div className="grid h-full place-items-center p-8"><p className="whitespace-pre-wrap break-words text-center text-3xl font-bold">{item.body}</p></div>}
        {item.kind === "image" && (mediaUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={mediaUrl} alt={item.body ?? "Statut"} className="h-full w-full object-contain" />
          : <div className="grid h-full place-items-center text-sm opacity-70">Chargement…</div>)}
        {item.kind === "video" && (mediaUrl
          ? <video key={mediaUrl} src={mediaUrl} autoPlay playsInline className="h-full w-full object-contain"
              onTimeUpdate={(e) => setVp((e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100)} onEnded={next} />
          : <div className="grid h-full place-items-center text-sm opacity-70">Chargement…</div>)}
        {item.kind === "link" && (
          <div className="grid h-full place-items-center p-8"><div className="flex w-full max-w-sm flex-col gap-3 text-center">
            {item.body && <p className="whitespace-pre-wrap break-words text-2xl font-bold">{item.body}</p>}
            <a href={item.link_url ?? "#"} target="_blank" rel="noopener noreferrer" className="btn bg-white text-black"><ExternalLink size={18} />Ouvrir {domain}</a>
          </div></div>
        )}
        {item.kind === "quiz" && (
          <div className="grid h-full place-items-center p-8"><div className="flex w-full max-w-sm flex-col gap-3 text-center">
            <p className="text-xs font-bold uppercase tracking-wider opacity-80">Quiz</p>
            <p className="text-3xl font-black">{item.quizzes?.title ?? "Quiz indisponible"}</p>
            {item.body && <p className="whitespace-pre-wrap break-words opacity-90">{item.body}</p>}
            {item.quiz_id && item.quizzes && <button onClick={() => router.push(`/quiz/${item.quiz_id}`)} className="btn bg-white text-black"><Play size={18} />Jouer</button>}
          </div></div>
        )}
        {(item.kind === "image" || item.kind === "video") && item.body && (
          <p className="absolute inset-x-0 bottom-24 px-6 text-center text-lg font-semibold" style={{ textShadow: "0 1px 6px #000" }}>{item.body}</p>
        )}
        {/* zones de tap : gauche = précédent, droite = suivant (au-dessus du média, sous les boutons) */}
        <button className="absolute inset-y-24 left-0 w-1/3" onClick={prev} aria-label="Précédent" />
        <button className="absolute inset-y-24 right-0 w-2/3" onClick={next} aria-label="Suivant" />
      </div>

      <div className="absolute inset-x-0 bottom-0 z-20 p-3 pb-[max(12px,env(safe-area-inset-bottom))]" style={{ background: "linear-gradient(transparent, #000b)" }}>
        {mine ? (
          <div>
            <button onClick={() => setShowViewers((v) => !v)} className="mx-auto flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm"><Eye size={18} />{viewers.length} vue{viewers.length > 1 ? "s" : ""}</button>
            {showViewers && (
              <ul className="mt-2 max-h-40 overflow-y-auto rounded-2xl bg-black/70 p-3 text-sm">
                {viewers.length ? viewers.map((v) => <li key={v.viewer_id} className="py-1">{v.username}</li>) : <li className="opacity-70">Personne n&apos;a encore vu ce statut.</li>}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center gap-3">
            {EMOJIS.map((e) => <button key={e} onClick={() => react(e)} className="text-2xl transition active:scale-125" aria-label={`Réagir ${e}`}>{e}</button>)}
            {sent && <span className="text-xs opacity-80">{sent}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
