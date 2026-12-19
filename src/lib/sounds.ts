import { supabase } from "@/lib/supabase/client";

export type SoundEvent =
  | "correct" | "wrong" | "like" | "scroll" | "swipe"
  | "finish" | "record" | "message_in" | "message_out" | "challenge_win" | "challenge_lose";

export const SOUND_LABELS: Record<SoundEvent, string> = {
  correct: "Bonne réponse",
  wrong: "Mauvaise réponse",
  like: "J'aime",
  scroll: "Défilement du fil",
  swipe: "Balayage (question suivante)",
  finish: "Fin d'un quiz",
  record: "Nouveau record",
  message_in: "Message reçu",
  message_out: "Message envoyé",
  challenge_win: "Défi réussi (1re place)",
  challenge_lose: "Défi terminé (hors podium)",
};
export const SOUND_ORDER = Object.keys(SOUND_LABELS) as SoundEvent[];

// Les sons « de résultat » ne se superposent jamais : le dernier lancé remplace le précédent.
const RESULT: ReadonlySet<SoundEvent> = new Set<SoundEvent>(["correct", "wrong", "finish", "record", "challenge_win", "challenge_lose"]);
const MIN_GAP: Partial<Record<SoundEvent, number>> = { scroll: 250 };
const DEFAULT_GAP = 80; // même son relancé dans ce délai = déclenchement multiple, ignoré

const urls: Partial<Record<SoundEvent, string>> = {};
const raw: Partial<Record<SoundEvent, ArrayBuffer>> = {};
const buffers: Partial<Record<SoundEvent, AudioBuffer>> = {};
const fallback: Partial<Record<SoundEvent, HTMLAudioElement>> = {};
const lastAt: Partial<Record<SoundEvent, number>> = {};
const active = new Map<SoundEvent, AudioBufferSourceNode>();
let ctx: AudioContext | null = null;
let loading: Promise<void> | null = null;
let listening = false;

export function isMuted(): boolean {
  try { return localStorage.getItem("qb-muted") === "1"; } catch { return false; }
}
export function setMuted(v: boolean) {
  try { localStorage.setItem("qb-muted", v ? "1" : "0"); } catch { /* stockage indisponible */ }
  if (v) stopAll();
}

function stopAll() {
  active.forEach((s) => { try { s.stop(); } catch { /* déjà arrêté */ } });
  active.clear();
  Object.values(fallback).forEach((a) => { try { a?.pause(); } catch { /* ignore */ } });
}

async function decodeAll() {
  if (!ctx) return;
  const c = ctx;
  await Promise.all((Object.keys(raw) as SoundEvent[]).map(async (e) => {
    if (buffers[e] || !raw[e]) return;
    try { buffers[e] = await c.decodeAudioData(raw[e]!.slice(0)); } catch { /* format illisible : le repli HTMLAudio prend le relais */ }
  }));
}

/** Les navigateurs interdisent de démarrer le son avant un geste de l'utilisateur : on prépare le moteur au premier toucher. */
function unlockOnFirstGesture() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const go = () => {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC && !ctx) {
      try {
        ctx = new AC({ latencyHint: "interactive" });
        const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); // déverrouillage iOS
      } catch { ctx = null; }
    }
    void ctx?.resume?.();
    void decodeAll();
    ["pointerdown", "touchend", "keydown", "click"].forEach((t) => window.removeEventListener(t, go, true));
  };
  ["pointerdown", "touchend", "keydown", "click"].forEach((t) => window.addEventListener(t, go, { capture: true, passive: true }));
}

/** Télécharge et prépare tous les sons une seule fois : au moment de jouer, plus aucun réseau n'est utilisé. */
export function loadSounds(): Promise<void> {
  unlockOnFirstGesture();
  loading ??= (async () => {
    const { data } = await supabase.from("sound_settings").select("event,url");
    data?.forEach((r) => { if (r.url) urls[r.event as SoundEvent] = r.url; });
    await Promise.all((Object.keys(urls) as SoundEvent[]).map(async (e) => {
      const u = urls[e]!;
      // Repli (lecteur HTML) préchargé : utilisé tant que le moteur audio n'est pas déverrouillé.
      const a = new Audio(); a.preload = "auto"; a.src = u; a.load(); fallback[e] = a;
      try { const r = await fetch(u, { cache: "force-cache" }); if (r.ok) raw[e] = await r.arrayBuffer(); } catch { /* hors ligne : repli */ }
    }));
    await decodeAll();
  })();
  return loading;
}

export function reloadSounds(): Promise<void> {
  loading = null;
  stopAll();
  [urls, raw, buffers, fallback].forEach((o) => (Object.keys(o) as SoundEvent[]).forEach((k) => delete o[k]));
  return loadSounds();
}

export function play(e: SoundEvent, force = false) {
  if (typeof window === "undefined" || (!force && isMuted())) return;
  const now = performance.now();
  if (!force && now - (lastAt[e] ?? -1e9) < (MIN_GAP[e] ?? DEFAULT_GAP)) return;
  lastAt[e] = now;
  if (!urls[e]) return;

  // Un son de résultat remplace celui qui jouait encore.
  if (RESULT.has(e)) {
    active.forEach((s, k) => { if (RESULT.has(k)) { try { s.stop(); } catch { /* ignore */ } active.delete(k); } });
    (Object.keys(fallback) as SoundEvent[]).forEach((k) => { if (RESULT.has(k)) { try { fallback[k]?.pause(); } catch { /* ignore */ } } });
  }

  const buf = buffers[e];
  if (ctx && buf) {
    if (ctx.state !== "running") void ctx.resume?.();
    if (ctx.state === "running") {
      try {
        active.get(e)?.stop();
        const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination);
        s.onended = () => { if (active.get(e) === s) active.delete(e); };
        active.set(e, s); s.start(0);
        return;
      } catch { /* on tente le repli */ }
    }
  }
  const a = fallback[e];
  if (a) { try { a.currentTime = 0; void a.play().catch(() => {}); } catch { /* lecture refusée par le navigateur */ } }
}
