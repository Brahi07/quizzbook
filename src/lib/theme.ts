import { supabase } from "@/lib/supabase/client";

export type ThemePref = "light" | "dark" | "auto";
const KEY = "qb-theme";

export function getThemePref(): ThemePref {
  try { const v = localStorage.getItem(KEY); if (v === "light" || v === "dark") return v; } catch { /* stockage indisponible */ }
  return "auto";
}

export function applyTheme(pref: ThemePref) {
  try { localStorage.setItem(KEY, pref); } catch { /* stockage indisponible */ }
  const dark = pref === "dark" || (pref === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0C151D" : "#FFFFFF");
}

/** Applique le thème et l'enregistre sur le compte (métadonnées Auth : aucune table à créer). */
export async function saveTheme(pref: ThemePref) {
  applyTheme(pref);
  const { error } = await supabase.auth.updateUser({ data: { theme: pref } });
  return !error;
}

/** Exécuté avant le premier affichage : évite le flash clair et capte tôt la proposition d'installation. */
export const BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem("qb-theme");var d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}
addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__qbInstall=e;dispatchEvent(new Event("qb-install"))});})();`;
