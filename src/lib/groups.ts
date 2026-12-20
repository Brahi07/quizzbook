import { supabase } from "@/lib/supabase/client";

/** URL publique de la photo d'un groupe (bucket « group-avatars », chemin non devinable). */
export function groupPhotoUrl(path: string | null | undefined): string | null {
  return path ? supabase.storage.from("group-avatars").getPublicUrl(path).data.publicUrl : null;
}

export const inviteUrl = (token: string) => `${window.location.origin}/join/${token}`;
