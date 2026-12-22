import { supabase } from "@/lib/supabase/client";

/** Appelle la fonction serveur « account » et renvoie son message d'erreur lisible (ou null). */
export async function accountAction(body: Record<string, string>): Promise<string | null> {
  const { error } = await supabase.functions.invoke("account", { body });
  if (!error) return null;
  const msg = await (error as { context?: Response }).context?.json().then((b) => b?.error as string).catch(() => null);
  return msg || "Le service ne répond pas. Réessaie.";
}
