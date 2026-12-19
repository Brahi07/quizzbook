export type FeedAnswer = { id: string; position: number; text: string };
export type FeedQuestion = { id: string; position: number; text: string; quiz_answers: FeedAnswer[] };
export type FeedQuiz = {
  id: string; title: string; description: string | null; category: string;
  difficulty: "facile" | "moyen" | "difficile"; question_count: number; play_count: number;
  like_count: number; comment_count: number; published_at: string; creator_id: string;
  profiles: { username: string; avatar_url: string | null; qb_id: string } | null;
  quiz_questions: FeedQuestion[];
  bg_image_path?: string | null;
  theme?: string;
};
export const CATEGORIES = ["Culture générale", "Afrique", "Histoire", "Géographie", "Sciences", "Sport", "Musique", "Cinéma", "Religion", "Business", "Technologie", "Divertissement"];

export type StatusKind = "text" | "image" | "video" | "link" | "quiz";
export type StatusVisibility = "public" | "followers" | "contacts" | "selected" | "except";
export type StatusRow = {
  id: string; user_id: string; kind: StatusKind; body: string | null; bg_color: string;
  media_path: string | null; link_url: string | null; quiz_id: string | null;
  visibility: StatusVisibility; created_at: string; expires_at?: string;
  profiles: { username: string; qb_id: string; avatar_url?: string | null } | null;
  quizzes: { title: string } | null;
};
export const VISIBILITY_LABELS: Record<StatusVisibility, string> = {
  public: "Tout le monde",
  followers: "Mes abonnés",
  contacts: "Mes contacts (abonnement mutuel)",
  selected: "Personnes sélectionnées",
  except: "Tout le monde sauf…",
};
