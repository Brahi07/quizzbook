"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { StatusRow } from "@/lib/types";
import StoryViewer, { type Group } from "@/components/StoryViewer";

export default function StoriesRail() {
  const [me, setMe] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setMe(user.id);
    // La règle de visibilité est appliquée par la base (RLS) : on ne reçoit que les statuts autorisés.
    const { data } = await supabase.from("statuses")
      .select("id,user_id,kind,body,bg_color,media_path,link_url,quiz_id,visibility,created_at,profiles:user_id(username,qb_id),quizzes:quiz_id(title)")
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: true }).returns<StatusRow[]>();
    const rows = data ?? [];
    const map = new Map<string, Group>();
    rows.forEach((r) => {
      const g = map.get(r.user_id) ?? { userId: r.user_id, username: r.profiles?.username ?? "?", items: [] };
      g.items.push(r); map.set(r.user_id, g);
    });
    const list = [...map.values()].sort((a, b) => (a.userId === user.id ? -1 : b.userId === user.id ? 1 : 0));
    setGroups(list);
    if (rows.length) {
      const { data: v } = await supabase.from("status_views").select("status_id").eq("viewer_id", user.id).in("status_id", rows.map((r) => r.id));
      setSeen(new Set((v ?? []).map((x) => x.status_id)));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const mine = groups.find((g) => g.userId === me);
  const others = groups.filter((g) => g.userId !== me);
  const ring = (g: Group) => g.items.every((i) => i.user_id === me || seen.has(i.id)) ? "var(--line)" : "var(--accent)";

  return (
    <>
      <div className="flex gap-3 overflow-x-auto px-4 pb-1 pt-3" style={{ scrollbarWidth: "none" }}>
        <div className="flex w-14 shrink-0 flex-col items-center gap-1 text-[10px]">
          {mine ? (
            <button onClick={() => setOpen(groups.indexOf(mine))} className="grid h-14 w-14 place-items-center rounded-full p-[2px]" style={{ background: "var(--brand)" }} aria-label="Voir mon statut">
              <span className="grid h-full w-full place-items-center rounded-full bg-black/60 text-lg font-bold">{mine.username[0].toUpperCase()}</span>
            </button>
          ) : (
            <Link href="/status/new" className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed border-white/60 bg-black/30" aria-label="Ajouter un statut"><Plus /></Link>
          )}
          <span className="max-w-full truncate">Mon statut</span>
          {mine && <Link href="/status/new" className="-mt-1 text-[10px] underline">Ajouter</Link>}
        </div>
        {others.map((g) => (
          <button key={g.userId} onClick={() => setOpen(groups.indexOf(g))} className="flex w-14 shrink-0 flex-col items-center gap-1 text-[10px]">
            <span className="grid h-14 w-14 place-items-center rounded-full p-[2px]" style={{ background: ring(g) }}>
              <span className="grid h-full w-full place-items-center rounded-full bg-black/60 text-lg font-bold">{g.username[0].toUpperCase()}</span>
            </span>
            <span className="max-w-full truncate">{g.username}</span>
          </button>
        ))}
      </div>
      {open !== null && me && (
        <StoryViewer groups={groups} startGroup={open} meId={me}
          onSeen={(id) => setSeen((s) => new Set(s).add(id))}
          onClose={() => { setOpen(null); load(); }} />
      )}
    </>
  );
}
