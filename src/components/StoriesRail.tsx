"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { StatusRow } from "@/lib/types";
import StoryViewer, { type Group } from "@/components/StoryViewer";
import { Avatar } from "@/components/ui";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getUid } from "@/lib/session";
import { peekSigned, preloadImage, preloadVideo, signMany } from "@/lib/media";

const COLS = "id,user_id,kind,body,bg_color,media_path,link_url,quiz_id,visibility,created_at,expires_at,profiles:user_id(username,qb_id,avatar_url),quizzes:quiz_id(title)";

function build(rows: StatusRow[], uid: string): Group[] {
  const now = Date.now();
  const map = new Map<string, Group>();
  rows.filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now).forEach((r) => {
    const g = map.get(r.user_id) ?? { userId: r.user_id, username: r.profiles?.username ?? "?", avatarUrl: r.profiles?.avatar_url, items: [] };
    g.items.push(r); map.set(r.user_id, g);
  });
  return [...map.values()].sort((a, b) => (a.userId === uid ? -1 : b.userId === uid ? 1 : 0));
}

/** Télécharge d'avance les médias des statuts pour qu'ils s'ouvrent instantanément. */
async function warm(rows: StatusRow[]) {
  const withMedia = rows.filter((r) => r.media_path && (r.kind === "image" || r.kind === "video"));
  if (!withMedia.length) return;
  const urls = await signMany("statuses", withMedia.map((r) => r.media_path!));
  let videos = 0;
  withMedia.forEach((r) => {
    const u = urls[r.media_path!];
    if (r.kind === "image") preloadImage(u);
    else if (videos++ < 2) preloadVideo(u);
  });
}

export default function StoriesRail() {
  const [me, setMe] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    const uid = await getUid();
    if (!uid) return;
    setMe(uid);
    // La règle de visibilité est appliquée par la base (RLS) : on ne reçoit que les statuts autorisés.
    const { data } = await supabase.from("statuses").select(COLS)
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: true }).returns<StatusRow[]>();
    if (!data) return;
    cacheSet(`stories:${uid}`, data);
    setGroups(build(data, uid));
    warm(data);
    if (data.length) {
      const { data: v } = await supabase.from("status_views").select("status_id").eq("viewer_id", uid).in("status_id", data.map((r) => r.id));
      const ids = (v ?? []).map((x) => x.status_id);
      cacheSet(`seen:${uid}`, ids); setSeen(new Set(ids));
    } else setSeen(new Set());
  }, []);

  useEffect(() => {
    // Affichage immédiat depuis le cache, puis actualisation.
    getUid().then((uid) => {
      if (!uid) return;
      const cached = cacheGet<StatusRow[]>(`stories:${uid}`);
      if (cached) { setMe(uid); setGroups(build(cached, uid)); setSeen(new Set(cacheGet<string[]>(`seen:${uid}`) ?? [])); warm(cached); }
    });
    load();
  }, [load]);

  const mine = groups.find((g) => g.userId === me);
  const others = groups.filter((g) => g.userId !== me);
  const ring = (g: Group) => g.items.every((i) => i.user_id === me || seen.has(i.id)) ? "var(--line)" : "var(--brand)";

  function openGroup(g: Group) {
    // Les médias du premier statut sont déjà prêts : on s'assure juste de leur disponibilité.
    const first = g.items[0]; if (first?.media_path) peekSigned("statuses", first.media_path);
    setOpen(groups.indexOf(g));
  }

  return (
    <>
      <div className="no-scrollbar flex gap-3 overflow-x-auto px-3 pb-2">
        <div className="flex w-14 shrink-0 flex-col items-center gap-1 text-[10px]">
          {mine ? (
            <button onClick={() => openGroup(mine)} className="grid h-14 w-14 place-items-center rounded-full border-2" style={{ borderColor: "var(--brand)" }} aria-label="Voir mon statut">
              <Avatar name={mine.username} url={mine.avatarUrl} size={46} />
            </button>
          ) : (
            <Link href="/status/new" className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed" style={{ borderColor: "var(--line)", color: "var(--brand-ink)" }} aria-label="Ajouter un statut"><Plus /></Link>
          )}
          <span className="max-w-full truncate">Mon statut</span>
          {mine && <Link href="/status/new" className="-mt-1 text-[10px] underline">Ajouter</Link>}
        </div>
        {others.map((g) => (
          <button key={g.userId} onClick={() => openGroup(g)} className="flex w-14 shrink-0 flex-col items-center gap-1 text-[10px]">
            <span className="grid h-14 w-14 place-items-center rounded-full border-2" style={{ borderColor: ring(g) }}>
              <Avatar name={g.username} url={g.avatarUrl} size={46} />
            </span>
            <span className="max-w-full truncate">{g.username}</span>
          </button>
        ))}
      </div>
      {open !== null && me && (
        <StoryViewer groups={groups} startGroup={open} meId={me}
          onSeen={(id) => setSeen((s) => (s.has(id) ? s : new Set(s).add(id)))}
          onClose={() => { setOpen(null); load(); }} />
      )}
    </>
  );
}
