import { supabase } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image";
import type { ThemeId } from "@/lib/quiz-themes";
import { sniffBlob } from "@/lib/filecheck";

export type AgentConfig = {
  name: string; handle: string; persona: string; bio: string; specialty: string;
  quizzes_per_day: number; questions_per_quiz: number; difficulty: string; audience: string; choices_per_question: number;
  language: string; subtopics: string[]; explanations: boolean; use_web: boolean;
  schedule_mode: "auto" | "fixed"; fixed_times: string[]; window_start: string; window_end: string; days: number[];
  timezone: string; pauses: { from: string; to: string }[]; max_attempts: number; max_attempts_per_day: number;
  theme_mode: "auto" | "fixed"; theme: ThemeId;
};

export const DEFAULT_AGENT: AgentConfig = {
  name: "", handle: "", persona: "", bio: "", specialty: "",
  quizzes_per_day: 3, questions_per_quiz: 10, difficulty: "mixte", audience: "grand_public", choices_per_question: 4,
  language: "français", subtopics: [], explanations: true, use_web: false,
  schedule_mode: "auto", fixed_times: ["08:00", "13:00", "20:00"], window_start: "08:00", window_end: "21:00", days: [1, 2, 3, 4, 5, 6, 7],
  timezone: "Africa/Ouagadougou", pauses: [], max_attempts: 3, max_attempts_per_day: 15,
  theme_mode: "auto", theme: "default",
};

export const SPECIALTIES = ["SVT et sciences naturelles", "Culture générale", "Football", "Cinéma et séries", "Histoire et géographie", "Mathématiques", "Physique-chimie", "Technologie et informatique", "Musique", "Littérature", "Actualités", "Éducation et apprentissage"];
export const AUDIENCE_LABELS: Record<string, string> = { debutant: "Débutant", college: "Collège", lycee: "Lycée", universitaire: "Université", grand_public: "Grand public" };
export const TIMEZONES = ["Africa/Ouagadougou", "Africa/Abidjan", "Africa/Dakar", "Africa/Bamako", "Africa/Lagos", "Africa/Douala", "Africa/Kinshasa", "Africa/Casablanca", "Africa/Nairobi", "Europe/Paris", "America/Montreal", "UTC"];
export const STATUS_LABELS: Record<string, string> = { active: "Actif", paused: "Suspendu", retired: "Archivé" };

export const fmtDate = (iso: string | null | undefined, tz = "Africa/Ouagadougou") =>
  iso ? new Intl.DateTimeFormat("fr-FR", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";

/** Appelle la fonction serveur des agents et renvoie son message d'erreur lisible. */
export async function createAgent(config: AgentConfig): Promise<{ agent_id: string; user_id: string }> {
  const { data, error } = await supabase.functions.invoke("agent-engine", { body: { action: "create_agent", config } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((b) => b?.error as string).catch(() => null) : null;
    throw new Error(msg || "Le service des agents ne répond pas. Réessaie.");
  }
  return data;
}

export async function uploadAgentPhoto(agentId: string, userId: string, file: File): Promise<string> {
  const blob = await compressImage(file, 512, 0.85);
  const type = await sniffBlob(blob, "image");
  if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type)) throw new Error("Ce fichier n'est pas une image JPG, PNG ou WebP.");
  if (blob.size > 2 * 1024 * 1024) throw new Error("Image trop lourde (2 Mo maximum).");
  const path = `${userId}/${Date.now()}.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`;
  const up = await supabase.storage.from("avatars").upload(path, blob, { contentType: type });
  if (up.error) throw new Error(up.error.message);
  const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const { error } = await supabase.rpc("admin_agent_set_avatar", { p_agent: agentId, p_url: url });
  if (error) { await supabase.storage.from("avatars").remove([path]); throw new Error(error.message); }
  return url;
}

/** Envoie l'image de fond d'un agent (utilisée à la place des thèmes), ou la retire avec file = null. */
export async function setAgentBackground(agentId: string, userId: string, file: File | null): Promise<void> {
  let path: string | null = null;
  if (file) {
    const blob = await compressImage(file);
    const type = await sniffBlob(blob, "image");
    if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type)) throw new Error("Ce fichier n'est pas une image JPG, PNG ou WebP.");
    if (blob.size > 5 * 1024 * 1024) throw new Error("Image de fond trop lourde (5 Mo maximum).");
    path = `${userId}/agent-${Date.now()}.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`;
    const up = await supabase.storage.from("quiz-backgrounds").upload(path, blob, { contentType: type, upsert: false, cacheControl: "31536000" });
    if (up.error) throw new Error(up.error.message);
  }
  const { error } = await supabase.rpc("admin_agent_set_background", { p_agent: agentId, p_path: path });
  if (error) throw new Error(error.message);
}
