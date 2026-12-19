"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, ExternalLink, Play, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { StatusRow } from "@/lib/types";
import { confirmDialog } from "@/components/ui/Dialog";
import { peekSigned, preloadImage, preloadVideo, signMany } from "@/lib/media";

export type Group = { userId: string; username: string; avatarUrl?: string | null; items: StatusRow[] };
const EMOJIS = ["❤️", "😂", "😮", "👏", "🔥"];
const IMAGE_MS = 10000;
// Texte : le temps de lire (6 s minimum, 15 s maximum).
const textMs = (s: StatusRow) => Math.min(15000, Math.max(6000, 4000 + (s.body?.length ?? 0) * 60));
const durationOf = (s: StatusRow) => (s.kind === "image" ? IMAGE_MS : textMs(s));
const needsMedia = (s: StatusRow) => s.kind === "image" || s.kind === "video";

export default function StoryViewer({ groups, startGroup, meId, onClose, onSeen }: {
  groups: Group[]; startGroup: number; meId: string; onClose: () => void; onSeen: (id: string) => void;
}) {
  const router = useRouter();
  const [g, setG] = useState(startGroup);
  const [s, setS] = useState(0);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [viewers, setViewers] = useState<{ viewer_id: string; username: string }[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [sent, setSent] = useState("");
  const [paused, setPaused] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const elapsed = useRef(0);
  const press = useRef({ t: 0, x: 0 });

  const group = groups[g];
  const item = group?.items[s];
  const mine = item?.user_id === meId;

  const next = useCallback(() => {
    if (s < group.items.length - 1) setS(s + 1);
    else if (g < groups.length - 1) { setG(g + 1); setS(0); }
    else onClose();
  }, [s, g, group, groups.length, onClose]);
  const prev = useCallback(() => {
    if (s > 0) setS(s - 1);
    else if (g > 0) { setG(g - 1); setS(groups[g - 1].items.length - 1); }
  }, [s, g, groups]);
  const nextRef = useRef(next); nextRef.current = next;

  // Changement de statut : on repart de zéro, et le chrono ne démarre QUE quand le média est affiché.
  useEffect(() => {
    if (!item) return;
    elapsed.current = 0; setFailed(false); setShowViewers(false); setSent("");
    if (bar.current) bar.current.style.width = "0%";
    const cached = item.media_path ? peekSigned("statuses", item.media_path) : null;
    setMediaUrl(cached);
    setReady(!needsMedia(item));
    let alive = true;
    if (item.media_path && !cached) {
      signMany("statuses", [item.media_path]).then((m) => { if (alive) { const u = m[item.media_path!]; if (u) setMediaUrl(u); else { setFailed(true); setReady(true); } } });
    }
    if (item.user_id !== meId) {
      supabase.from("status_views").insert({ status_id: item.id, viewer_id: meId }).then(() => onSeen(item.id));
    } else {
      supabase.from("status_views").select("viewer_id,profiles:viewer_id(username)").eq("status_id", item.id)
        .then(({ data }) => { if (alive) setViewers((data ?? []).map((v) => ({ viewer_id: v.viewer_id, username: (v.profiles as unknown as { username: string } | null)?.username ?? "?" }))); });
    }
    // Les 3 statuts suivants sont téléchargés pendant que celui-ci s'affiche.
    const upcoming: StatusRow[] = [];
    let gi = g, si = s + 1;
    while (upcoming.length < 3 && gi < groups.length) {
      if (si < groups[gi].items.length) upcoming.push(groups[gi].items[si++]); else { gi++; si = 0; }
    }
    const paths = upcoming.filter((u) => u.media_path && needsMedia(u));
    if (paths.length) signMany("statuses", paths.map((u) => u.media_path!)).then((m) => paths.forEach((u) => { if (u.kind === "image") preloadImage(m[u.media_path!]); else preloadVideo(m[u.media_path!]); }));
    return () => { alive = false; };
  }, [item, meId, onSeen, g, s, groups]);

  // Chrono des images, textes et liens : avance seulement quand le contenu est prêt et que personne n'appuie dessus.
  useEffect(() => {
    if (!item || item.kind === "video" || !ready || paused || showViewers) return;
    const total = durationOf(item);
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last; last = now;
      if (bar.current) bar.current.style.width = `${Math.min(100, (elapsed.current / total) * 100)}%`;
      if (elapsed.current >= total) nextRef.current(); else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [item, ready, paused, showViewers]);

  // Vidéo : pause quand on maintient le doigt.
  useEffect(() => {
    const v = video.current; if (!v) return;
    if (paused || showViewers) v.pause(); else v.play().catch(() => {});
  }, [paused, showViewers, mediaUrl]);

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

  // Appui long = pause ; appui court = précédent (tiers gauche) ou suivant.
  const down = (e: React.PointerEvent) => { press.current = { t: Date.now(), x: e.clientX }; setPaused(true); };
  const up = (e: React.PointerEvent) => {
    setPaused(false);
    if (Date.now() - press.current.t > 250) return;
    const w = e.currentTarget.getBoundingClientRect();
    if (e.clientX - w.left < w.width / 3) prev(); else next();
  };

  if (!item) return null;
  const domain = item.link_url ? (() => { try { return new URL(item.link_url).hostname; } catch { return item.link_url; } })() : "";
  const loadingMedia = needsMedia(item) && !ready && !failed;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-label={`Statut de ${group.username}`}>
      <div className="absolute inset-x-0 top-0 z-20 p-3" style={{ background: "linear-gradient(#000a, transparent)" }}>
        <div className="flex gap-1">
          {group.items.map((it, i) => (
            <div key={it.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              {i < s ? <div className="h-full w-full bg-white" /> : i === s ? <div ref={bar} className="h-full bg-white" style={{ width: "0%" }} /> : null}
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
        {item.kind === "image" && mediaUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={item.id} src={mediaUrl} alt={item.body ?? "Statut"} className="h-full w-full object-contain" decoding="async"
            onLoad={() => setReady(true)} onError={() => { setFailed(true); setReady(true); }} />
        )}
        {item.kind === "video" && mediaUrl && (
          <video key={item.id} ref={video} src={mediaUrl} autoPlay playsInline preload="auto" className="h-full w-full object-contain"
            onLoadedData={() => setReady(true)} onPlaying={() => setReady(true)} onError={() => { setFailed(true); setReady(true); }}
            onTimeUpdate={(e) => { if (bar.current) bar.current.style.width = `${(e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100}%`; }}
            onEnded={next} />
        )}
        {loadingMedia && <div className="pointer-events-none absolute inset-0 grid place-items-center"><span className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/30 border-t-white" /></div>}
        {failed && <div className="absolute inset-0 grid place-items-center p-8 text-center text-sm opacity-80">Ce média n&apos;a pas pu être chargé. Touche l&apos;écran pour passer au suivant.</div>}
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
          <p className="pointer-events-none absolute inset-x-0 bottom-24 px-6 text-center text-lg font-semibold" style={{ textShadow: "0 1px 6px #000" }}>{item.body}</p>
        )}
        {/* Zone de toucher : appui court = naviguer, appui long = mettre en pause (au-dessus du média, sous les boutons) */}
        <div className="absolute inset-y-24 inset-x-0 touch-none select-none" onPointerDown={down} onPointerUp={up} onPointerCancel={() => setPaused(false)} onPointerLeave={() => setPaused(false)} />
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
