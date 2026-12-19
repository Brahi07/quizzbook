export type Challenge = {
  id: string; creator_id: string; quiz_id: string; title: string; description: string | null;
  visibility: "public" | "invite"; starts_at: string; ends_at: string | null; max_attempts: number;
  participant_count: number; created_at: string;
  quizzes: { title: string; question_count: number; category: string; theme?: string } | null;
  profiles: { username: string; avatar_url: string | null } | null;
};
export const CH_COLS = "id,creator_id,quiz_id,title,description,visibility,starts_at,ends_at,max_attempts,participant_count,created_at,quizzes:quiz_id(title,question_count,category,theme),profiles:creator_id(username,avatar_url)";

export type ChPhase = "upcoming" | "live" | "ended";
export function phase(c: Pick<Challenge, "starts_at" | "ends_at">, now = Date.now()): ChPhase {
  if (new Date(c.starts_at).getTime() > now) return "upcoming";
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return "ended";
  return "live";
}
export const PHASE_LABEL: Record<ChPhase, string> = { upcoming: "À venir", live: "En cours", ended: "Terminé" };

export const fmtDate = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export function fmtDuration(ms: number) {
  const m = Math.floor(ms / 60000), s = Math.round((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}
export type Row = { rank: number; user_id: string; username: string; avatar_url: string | null; best_score: number; total: number; best_time_ms: number; attempts: number };
