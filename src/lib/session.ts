import { supabase } from "@/lib/supabase/client";

// Identifiant de l'utilisateur lu depuis la session locale : aucun appel réseau (contrairement à getUser()).
let uid: string | null = null;
if (typeof window !== "undefined") supabase.auth.onAuthStateChange((_e, s) => { uid = s?.user.id ?? null; });

export async function getUid(): Promise<string | null> {
  if (uid) return uid;
  const { data: { session } } = await supabase.auth.getSession();
  uid = session?.user.id ?? null;
  return uid;
}
