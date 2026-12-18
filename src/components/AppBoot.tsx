"use client";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { clearCache } from "@/lib/cache";
import { applyTheme, getThemePref, type ThemePref } from "@/lib/theme";

/** Thème du compte, suivi du réglage du téléphone et enregistrement du service worker. */
export default function AppBoot() {
  useEffect(() => {
    applyTheme(getThemePref());
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const saved = session?.user.user_metadata?.theme as ThemePref | undefined;
      if (saved) applyTheme(saved);
      else if (event === "SIGNED_OUT") { applyTheme("auto"); clearCache(); }
    });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => applyTheme(getThemePref());
    mq.addEventListener("change", follow);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { data.subscription.unsubscribe(); mq.removeEventListener("change", follow); };
  }, []);
  return null;
}
