import { supabase } from "@/lib/supabase/client";

/**
 * Appel à la base avec délai maximal et nouvelles tentatives, pour les réseaux mobiles instables.
 * Réservé aux fonctions qui peuvent être rejouées sans effet en double.
 * Une erreur renvoyée par la base (avec un code) n'est pas rejouée.
 */
export async function rpcRetry(fn: string, args: Record<string, unknown>, tries = 3, timeoutMs = 6000): Promise<{ data: unknown; error: { message: string } | null }> {
  for (let n = 0; n < tries; n++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const { data, error } = await supabase.rpc(fn, args).abortSignal(ctrl.signal);
      if (!error) return { data, error: null };
      if (error.code) return { data: null, error };
    } catch { /* coupure réseau : on réessaie */ } finally { clearTimeout(timer); }
    if (n < tries - 1) await new Promise((r) => setTimeout(r, 400 * (n + 1)));
  }
  return { data: null, error: { message: "Connexion trop lente. Touche ta réponse pour réessayer." } };
}
