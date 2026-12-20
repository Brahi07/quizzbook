export type ConversationItem = {
  id: string; kind: "direct" | "group"; title: string | null; last_message_at: string; last_message_preview: string | null;
  avatar_path?: string | null; only_admins_add?: boolean; unread: number; member_count: number; other: { id: string; username: string; avatar_url: string | null } | null;
};
export const convName = (c: Pick<ConversationItem, "kind" | "title" | "other">) => (c.kind === "group" ? c.title ?? "Groupe" : c.other?.username ?? "Discussion");

export type Msg = {
  id: string; conversation_id: string; sender_id: string; kind: "text" | "voice" | "quiz" | "challenge";
  body: string | null; media_path: string | null; duration_ms: number | null; quiz_id: string | null; challenge_id: string | null;
  created_at: string; deleted_at: string | null; pending?: boolean; failed?: boolean;
};
export type Member = { user_id: string; role: "admin" | "member"; last_read_at: string; last_delivered_at: string; profiles: { username: string; avatar_url: string | null } | null };

export function timeLabel(iso: string) {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}
