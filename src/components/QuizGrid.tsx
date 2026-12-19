"use client";
import Link from "next/link";
import { Play, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { publicBgUrl } from "@/lib/media";

export type GridQuiz = {
  id: string; title: string; category: string; status?: string; play_count: number; like_count: number;
  bg_image_path: string | null; quiz_questions?: { position: number; text: string }[] | null;
};

/** Quiz d'un joueur avec leur première question (RLS : publiés, ou les siens). */
export async function fetchGridQuizzes(creatorId: string, publishedOnly: boolean): Promise<GridQuiz[]> {
  let q = supabase.from("quizzes")
    .select("id,title,category,status,play_count,like_count,bg_image_path,quiz_questions(position,text)")
    .eq("creator_id", creatorId);
  if (publishedOnly) q = q.eq("status", "published");
  const { data } = await q.order("created_at", { ascending: false })
    .order("position", { referencedTable: "quiz_questions", ascending: true })
    .limit(1, { referencedTable: "quiz_questions" })
    .returns<GridQuiz[]>();
  return data ?? [];
}

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} k` : String(n));

function Tile({ q }: { q: GridQuiz }) {
  const bg = publicBgUrl(q.bg_image_path);
  const draft = q.status && q.status !== "published";
  const first = q.quiz_questions?.[0]?.text ?? q.title;
  const body = (
    <>
      {bg && (/* eslint-disable-next-line @next/next/no-img-element */
        <img src={bg} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />)}
      {bg && <span aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,.65))" }} />}
      <span className="absolute left-1.5 top-1.5 max-w-[85%] truncate rounded-full px-1.5 py-0.5 text-[9px] font-semibold" style={{ background: "rgba(0,0,0,.45)", color: "#fff" }}>
        {draft ? "Brouillon" : q.category}
      </span>
      <span className="absolute inset-x-0 top-6 bottom-7 flex items-center justify-center px-2">
        <span className="line-clamp-5 break-words text-center text-[11px] font-bold leading-snug" style={{ color: bg ? "#fff" : "var(--ink)" }}>{first}</span>
      </span>
      <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 text-[11px] font-semibold" style={{ color: bg ? "#fff" : "var(--ink)" }}>
        <Play size={12} fill="currentColor" />{fmt(q.play_count)}
      </span>
    </>
  );
  const cls = "relative block aspect-[3/4] overflow-hidden rounded-lg";
  const style = { background: bg ? "#000" : "var(--brand-soft)", border: "1px solid var(--line)" };
  return draft
    ? <div className={cls} style={style} aria-label={`${q.title} (brouillon)`}>{body}</div>
    : <Link href={`/quiz/${q.id}`} className={`${cls} active:scale-[.97] transition`} style={style} aria-label={`Jouer : ${q.title}`}>{body}</Link>;
}

/** Grille de miniatures façon profil TikTok. `owner` ajoute la tuile « + » pour publier un quiz. */
export default function QuizGrid({ quizzes, owner = false, empty }: { quizzes: GridQuiz[]; owner?: boolean; empty: string }) {
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5">
        {owner && (
          <Link href="/create" aria-label="Publier un quiz" className="relative grid aspect-[3/4] place-items-center rounded-lg active:scale-[.97] transition"
            style={{ border: "2px dashed var(--brand)", color: "var(--brand-ink)", background: "var(--card)" }}>
            <span className="flex flex-col items-center gap-1 text-[11px] font-bold"><span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--brand)", color: "var(--on-brand)" }}><Plus size={24} /></span>Publier</span>
          </Link>
        )}
        {quizzes.map((q) => <Tile key={q.id} q={q} />)}
      </div>
      {!quizzes.length && <p className="py-6 text-center text-sm" style={{ color: "var(--mute)" }}>{empty}</p>}
    </>
  );
}
