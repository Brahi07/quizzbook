import { alertDialog, promptDialog } from "@/components/ui/Dialog";
import { supabase } from "@/lib/supabase/client";

export async function reportContent(type: "quiz" | "user" | "comment" | "status" | "message", id: string) {
  const reason = await promptDialog({ title: "Signaler", message: "Décris le problème (3 caractères min.).", ok: "Signaler", input: { type: "text", placeholder: "Motif", minLength: 3 } });
  if (!reason) return;
  const { error } = await supabase.rpc("report_content", { p_type: type, p_target: id, p_reason: reason.slice(0, 500) });
  await alertDialog(error ? error.message : "Merci, ton signalement a été envoyé.");
}
