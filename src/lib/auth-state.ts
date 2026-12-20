"use client";
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase/client";

// État de connexion partagé, lu depuis la session locale (aucun appel réseau) : visiteur ou membre.
type S = { ready: boolean; loggedIn: boolean };
let state: S = { ready: false, loggedIn: false };
const SERVER: S = { ready: false, loggedIn: false };
const subs = new Set<() => void>();
let started = false;

function set(next: S) {
  if (next.ready === state.ready && next.loggedIn === state.loggedIn) return;
  state = next; subs.forEach((f) => f());
}
function start() {
  if (started) return; started = true;
  supabase.auth.getSession().then(({ data }) => set({ ready: true, loggedIn: !!data.session }));
  supabase.auth.onAuthStateChange((_e, s) => set({ ready: true, loggedIn: !!s }));
}
const subscribe = (f: () => void) => { start(); subs.add(f); return () => { subs.delete(f); }; };

export function useAuth(): S {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
