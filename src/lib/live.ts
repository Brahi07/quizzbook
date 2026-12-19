"use client";
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase/client";
import { getUid } from "@/lib/session";
import { play } from "@/lib/sounds";
import type { RealtimeChannel } from "@supabase/supabase-js";

// État temps réel partagé : personnes en ligne (présence) et messages non lus (pastille de la barre du bas).
type State = { online: ReadonlySet<string>; unread: number; notifs: number };
let state: State = { online: new Set(), unread: 0, notifs: 0 };
const subs = new Set<() => void>();
const msgSubs = new Set<() => void>();
const emit = () => { state = { ...state }; subs.forEach((f) => f()); syncBadge(); };

/** Pastille sur l'icône de l'application installée (messages + notifications non vus). */
function syncBadge() {
  try {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    const total = state.unread + state.notifs;
    if (total > 0) nav.setAppBadge?.(total)?.catch(() => {});
    else nav.clearAppBadge?.()?.catch(() => {});
  } catch { /* API non disponible */ }
}

export function useLive(): State {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);
}
/** Appelé à chaque message reçu ou lu (liste des conversations, pastille…). */
export function onMessageActivity(fn: () => void) { msgSubs.add(fn); return () => { msgSubs.delete(fn); }; }

let timer: ReturnType<typeof setTimeout> | null = null;
export function refreshUnread() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    const { data } = await supabase.rpc("unread_total");
    if (typeof data === "number" && data !== state.unread) { state.unread = data; emit(); }
  }, 150);
}

let ntimer: ReturnType<typeof setTimeout> | null = null;
/** Recompte les notifications non vues (appelé à l'arrivée d'une notification ou après lecture). */
export function refreshNotifs() {
  if (ntimer) clearTimeout(ntimer);
  ntimer = setTimeout(async () => {
    const { data } = await supabase.rpc("unread_notifications");
    if (typeof data === "number" && data !== state.notifs) { state.notifs = data; emit(); }
  }, 150);
}
const notifSubs = new Set<() => void>();
/** Appelé à chaque changement de notifications (la page se recharge). */
export function onNotifActivity(fn: () => void) { notifSubs.add(fn); return () => { notifSubs.delete(fn); }; }

let started = false;
let channels: RealtimeChannel[] = [];
export async function startLive() {
  if (started) return;
  const uid = await getUid();
  if (!uid) return;
  started = true;
  refreshUnread(); refreshNotifs();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { refreshUnread(); refreshNotifs(); } });
  supabase.rpc("mark_delivered").then(() => {});

  const presence = supabase.channel("qb-online", { config: { private: true, presence: { key: uid } } });
  presence.on("presence", { event: "sync" }, () => { state.online = new Set(Object.keys(presence.presenceState())); emit(); })
    .subscribe(async (s) => { if (s === "SUBSCRIBED") await presence.track({ at: Date.now() }); });

  const feed = supabase.channel("qb-inbox")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
      if ((p.new as { sender_id?: string }).sender_id !== uid) { play("message_in"); supabase.rpc("mark_delivered").then(() => {}); }
      refreshUnread(); msgSubs.forEach((f) => f());
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members" }, () => { refreshUnread(); msgSubs.forEach((f) => f()); })
    .subscribe();
  const notif = supabase.channel("qb-notifs")
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => { refreshNotifs(); notifSubs.forEach((f) => f()); })
    .subscribe();
  channels = [presence, feed, notif];
}
export function stopLive() {
  channels.forEach((c) => supabase.removeChannel(c)); channels = [];
  started = false; state = { online: new Set(), unread: 0, notifs: 0 }; emit();
}
