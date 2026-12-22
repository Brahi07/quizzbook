import { supabase } from "@/lib/supabase/client";

// Mesure d'audience, uniquement après accord : un identifiant aléatoire par appareil, une visite comptée par jour.
const CONSENT = "qb-analytics";
/** true / false = choix fait ; null = pas encore demandé. */
export function getAnalytics(): boolean | null {
  try { const v = localStorage.getItem(CONSENT); return v === null ? null : v === "1"; } catch { return false; }
}
export function setAnalytics(on: boolean) {
  try { localStorage.setItem(CONSENT, on ? "1" : "0"); if (!on) { localStorage.removeItem(KEY); localStorage.removeItem(DAYKEY); } } catch { /* stockage indisponible */ }
  // Connecté : le choix est aussi enregistré sur le compte (sans effet pour un visiteur).
  supabase.auth.getSession().then(async ({ data }) => {
    if (data.session) {
      const { data: p } = await supabase.from("privacy_prefs").select("social_notifications").maybeSingle();
      await supabase.rpc("set_privacy_prefs", { p_analytics: on, p_social: p?.social_notifications ?? true });
    }
    if (on) trackVisit(!!data.session);
  });
}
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
  if (!getAnalytics()) return;
  const v = visitorId(); if (!v) return;
  const standalone = isStandalone();
  const stamp = `${new Date().toISOString().slice(0, 10)}:${standalone ? 1 : 0}:${loggedIn ? 1 : 0}`;
  try { if (localStorage.getItem(DAYKEY) === stamp) return; localStorage.setItem(DAYKEY, stamp); } catch { /* ignore */ }
  supabase.rpc("track_visit", { p_visitor: v, p_standalone: standalone }).then(() => {}, () => {});
}

/** Appelé à l'événement « appinstalled » : l'installation de la PWA est comptée une seule fois par appareil. */
export function trackInstall() {
  if (!getAnalytics()) return;
  const v = visitorId(); if (!v) return;
  const ua = navigator.userAgent;
  const platform = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "desktop";
  supabase.rpc("track_install", { p_visitor: v, p_platform: platform }).then(() => {}, () => {});
}
