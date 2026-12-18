"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MessageCirclePlus, MessageCircle, Users } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { cacheGet, cacheSet } from "@/lib/cache";
import { getUid } from "@/lib/session";
import { type ConversationItem, convName, timeLabel } from "@/lib/chat";
import { onMessageActivity, useLive } from "@/lib/live";
import { Avatar, EmptyState, Loading, PageHeader } from "@/components/ui";

export default function Messages() {
  const [list, setList] = useState<ConversationItem[] | null>(null);
  const [error, setError] = useState("");
  const { online } = useLive();

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_conversations");
    if (error) { setError(error.message); setList((l) => l ?? []); return; }
    setError("");
    const rows = data as ConversationItem[];
    setList(rows);
    const uid = await getUid(); if (uid) cacheSet(`convs:${uid}`, rows);
  }, []);

  useEffect(() => {
    getUid().then((uid) => { if (!uid) return; const c = cacheGet<ConversationItem[]>(`convs:${uid}`); if (c) setList((l) => l ?? c); });
    load();
    return onMessageActivity(load);
  }, [load]);

  return (
    <>
      <PageHeader title="Messages"><Link href="/messages/new" className="icon-btn" aria-label="Nouvelle discussion"><MessageCirclePlus size={22} /></Link></PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <p className="p-4 text-sm font-semibold" style={{ color: "var(--bad)" }}>{error} <button className="underline" onClick={load}>Réessayer</button></p>}
        {list === null ? <Loading /> : list.length === 0 ? (
          <EmptyState icon={<MessageCircle size={30} />} title="Aucune discussion" text="Écris à un joueur ou crée un groupe pour partager des quiz et des défis.">
            <Link href="/messages/new" className="btn btn-brand">Nouvelle discussion</Link>
          </EmptyState>
        ) : (
          <ul>
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-[var(--card)]" style={{ borderBottom: "1px solid var(--line)" }}>
                  <span className="relative shrink-0">
                    {c.kind === "group"
                      ? <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Users size={22} /></span>
                      : <Avatar name={convName(c)} url={c.other?.avatar_url} size={48} />}
                    {c.kind === "direct" && c.other && online.has(c.other.id) && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2" style={{ background: "var(--ok)", borderColor: "var(--bg)" }} aria-label="En ligne" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><b className="min-w-0 flex-1 truncate">{convName(c)}</b><span className="shrink-0 text-xs" style={{ color: c.unread ? "var(--brand-ink)" : "var(--mute)" }}>{timeLabel(c.last_message_at)}</span></span>
                    <span className="mt-0.5 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm" style={{ color: c.unread ? "var(--ink)" : "var(--mute)", fontWeight: c.unread ? 600 : 400 }}>{c.last_message_preview ?? "Nouvelle discussion"}</span>
                      {c.unread > 0 && <span className="grid min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold leading-5" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>{c.unread > 99 ? "99+" : c.unread}</span>}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
