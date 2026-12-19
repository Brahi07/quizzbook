import Link from "next/link";
import { Globe, Lock, Users } from "lucide-react";
import { themeStyle } from "@/lib/quiz-themes";
import { type Challenge, PHASE_LABEL, fmtDate, phase } from "@/lib/challenges";

export default function ChallengeCard({ c }: { c: Challenge }) {
  const ph = phase(c);
  return (
    <Link href={`/defis/${c.id}`} className="card block active:scale-[.99]" style={themeStyle(c.quizzes?.theme)}>
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 break-words font-bold leading-snug">{c.title}</h3>
        <span className={`chip shrink-0 ${ph === "live" ? "chip-brand" : ""}`}>{PHASE_LABEL[ph]}</span>
      </div>
      <p className="mt-1 truncate text-sm" style={{ color: "var(--mute)" }}>Quiz : {c.quizzes?.title ?? "indisponible"} · par {c.profiles?.username ?? "?"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: "var(--mute)" }}>
        <span className="inline-flex items-center gap-1">{c.visibility === "public" ? <Globe size={13} /> : <Lock size={13} />}{c.visibility === "public" ? "Public" : "Sur invitation"}</span>
        <span className="inline-flex items-center gap-1"><Users size={13} />{c.participant_count}</span>
        <span>{c.ends_at ? `jusqu'au ${fmtDate(c.ends_at)}` : "sans date limite"}</span>
      </div>
    </Link>
  );
}
