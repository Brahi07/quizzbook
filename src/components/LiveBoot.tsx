"use client";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { startLive, stopLive } from "@/lib/live";

/** Démarre la présence et les notifications de messages dès que l'utilisateur est connecté. */
export default function LiveBoot() {
  useEffect(() => {
    startLive();
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === "SIGNED_IN") startLive(); if (e === "SIGNED_OUT") stopLive(); });
    return () => data.subscription.unsubscribe();
  }, []);
  return null;
}
