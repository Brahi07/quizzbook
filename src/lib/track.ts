import { supabase } from "@/lib/supabase/client";

// Suivi anonyme : un identifiant aléatoire par appareil (aucune donnée personnelle), une visite comptée par jour.
const KEY = "qb-visitor";
const DAYKEY = "qb-visit-day";

function visitorId(): string | null {
  try {
    let v = localStorage.getItem(KEY);
    if (!v) { v = crypto.randomUUID(); localStorage.setItem(KEY, v); }
    return v;
  } catch { return null; }
}
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Enregistre la visite du jour (une seule fois par jour, et une fois de plus si l'utilisateur se connecte). */
export function trackVisit(loggedIn: boolean) {
  const v = visitorId(); if (!v) return;
  const standalone = isStandalone();
  const stamp = `${new Date().toISOString().slice(0, 10)}:${standalone ? 1 : 0}:${loggedIn ? 1 : 0}`;
  try { if (localStorage.getItem(DAYKEY) === stamp) return; localStorage.setItem(DAYKEY, stamp); } catch { /* ignore */ }
  supabase.rpc("track_visit", { p_visitor: v, p_standalone: standalone }).then(() => {}, () => {});
}

/** Appelé à l'événement « appinstalled » : l'installation de la PWA est comptée une seule fois par appareil. */
export function trackInstall() {
  const v = visitorId(); if (!v) return;
  const ua = navigator.userAgent;
  const platform = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "desktop";
  supabase.rpc("track_install", { p_visitor: v, p_platform: platform }).then(() => {}, () => {});
}
