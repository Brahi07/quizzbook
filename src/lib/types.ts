export type FeedQuiz = {
  id: string; title: string; description: string | null; category: string;
  difficulty: "facile" | "moyen" | "difficile"; question_count: number; play_count: number;
  like_count: number; comment_count: number; published_at: string; creator_id: string;
  profiles: { username: string; avatar_url: string | null; qb_id: string } | null;
};
export const CATEGORIES = ["Culture générale", "Afrique", "Histoire", "Géographie", "Sciences", "Sport", "Musique", "Cinéma", "Religion", "Business", "Technologie", "Divertissement"];
