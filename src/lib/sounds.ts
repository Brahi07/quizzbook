import { supabase } from "@/lib/supabase/client";

export type SoundEvent = "correct" | "wrong" | "like" | "scroll" | "swipe";
export const SOUND_LABELS: Record<SoundEvent, string> = {
  correct: "Bonne réponse",
  wrong: "Mauvaise réponse",
  like: "J'aime",
  scroll: "Défilement du fil",
  swipe: "Balayage (question suivante)",
};

const urls: Partial<Record<SoundEvent, string>> = {};
const cache: Partial<Record<SoundEvent, HTMLAudioElement>> = {};
let loading: Promise<void> | null = null;
let lastScroll = 0;

export function isMuted(): boolean {
  try { return localStorage.getItem("qb-muted") === "1"; } catch { return false; }
}
export function setMuted(v: boolean) {
  try { localStorage.setItem("qb-muted", v ? "1" : "0"); } catch { /* stockage indisponible */ }
}

export function loadSounds(): Promise<void> {
  loading ??= (async () => {
    const { data } = await supabase.from("sound_settings").select("event,url");
    data?.forEach((r) => { if (r.url) urls[r.event as SoundEvent] = r.url; });
  })();
  return loading;
}

export function reloadSounds(): Promise<void> {
  loading = null;
  (Object.keys(urls) as SoundEvent[]).forEach((k) => delete urls[k]);
  (Object.keys(cache) as SoundEvent[]).forEach((k) => delete cache[k]);
  return loadSounds();
}

export function play(e: SoundEvent, force = false) {
  if (typeof window === "undefined" || (!force && isMuted())) return;
  if (e === "scroll") { const n = Date.now(); if (n - lastScroll < 250) return; lastScroll = n; }
  const url = urls[e];
  if (!url) return;
  let a = cache[e];
  if (!a) { a = new Audio(url); a.preload = "auto"; cache[e] = a; }
  try { a.currentTime = 0; void a.play().catch(() => {}); } catch { /* lecture refusée par le navigateur */ }
}
