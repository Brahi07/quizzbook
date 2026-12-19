"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, Search } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { getUid } from "@/lib/session";
import { Loading, PageHeader } from "@/components/ui";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type QuizLite = { id: string; title: string; category: string; question_count: number; creator_id: string };
const toISO = (v: string) => (v ? new Date(v).toISOString() : null);

export default function NewChallenge() {
  const router = useRouter();
  const [quiz, setQuiz] = useState<QuizLite | null>(null);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<QuizLite[]>([]);
  const [title, setTitle] = useState(""); const [desc, setDesc] = useState("");
  const [visibility, setVisibility] = useState<"public" | "invite">("public");
  const [starts, setStarts] = useState(""); const [ends, setEnds] = useState("");
  const [attempts, setAttempts] = useState(1);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [origin, setOrigin] = useState<string | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const f = sp.get("from"); if (f && UUID.test(f)) setOrigin(f);
    const id = sp.get("quiz");
    if (!id) { setLoading(false); return; }
    supabase.from("quizzes").select("id,title,category,question_count,creator_id").eq("id", id).eq("status", "published").maybeSingle<QuizLite>()
      .then(({ data }) => { if (data) { setQuiz(data); setTitle(`Défi : ${data.title}`.slice(0, 80)); } else setError("Ce quiz n'est pas disponible (il doit être publié)."); setLoading(false); });
  }, []);

  // Recherche de quiz : sans texte, on propose d'abord les quiz publiés par l'utilisateur.
  useEffect(() => {
    if (quiz) return;
    const t = setTimeout(async () => {
      const q = term.trim().replace(/[%,()*\\]/g, "");
      let query = supabase.from("quizzes").select("id,title,category,question_count,creator_id").eq("status", "published").limit(12);
      if (q.length >= 2) query = query.ilike("title", `%${q}%`).order("play_count", { ascending: false });
      else { const uid = await getUid(); query = uid ? query.eq("creator_id", uid).order("published_at", { ascending: false }) : query; }
      const { data } = await query.returns<QuizLite[]>();
      setResults(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [term, quiz]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!quiz) return setError("Choisis un quiz.");
    if (title.trim().length < 1) return setError("Donne un titre au défi.");
    const s = toISO(starts), en = toISO(ends);
    if (en && new Date(en).getTime() <= Date.now()) return setError("La date de fin doit être dans le futur.");
    if (s && en && new Date(en) <= new Date(s)) return setError("La fin doit être après le début.");
    if (lock.current) return;
    lock.current = true; setBusy(true);
    const { data, error } = await supabase.rpc("create_challenge", { p_quiz: quiz.id, p_title: title, p_description: desc, p_visibility: visibility, p_starts: s, p_ends: en, p_max_attempts: attempts });
    if (error) { lock.current = false; setBusy(false); return setError(error.message); }
    // Créé depuis une conversation : on y retourne pour proposer le partage ; sinon page du défi.
    router.replace(origin ? `/messages/${origin}?share=challenge:${data as string}` : `/defis/${data as string}`);
  }

  return (
    <>
      <PageHeader title="Lancer un défi" back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-8">
        {loading ? <Loading /> : !quiz ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm" style={{ color: "var(--mute)" }}>Choisis le quiz sur lequel tu veux défier tes amis.</p>
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--mute)" }} />
              <input className="field !pl-10" placeholder="Rechercher un quiz par titre" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Rechercher un quiz" />
            </div>
            <p className="text-xs font-semibold" style={{ color: "var(--mute)" }}>{term.trim().length >= 2 ? "Résultats" : "Tes quiz publiés"}</p>
            {results.map((q) => (
              <button key={q.id} className="card flex items-center gap-3 text-left" onClick={() => { setQuiz(q); setTitle(`Défi : ${q.title}`.slice(0, 80)); }}>
                <span className="min-w-0 flex-1"><b className="block truncate">{q.title}</b><span className="text-xs" style={{ color: "var(--mute)" }}>{q.category} · {q.question_count} question{q.question_count > 1 ? "s" : ""}</span></span>
                <Plus size={18} />
              </button>
            ))}
            {!results.length && <p className="text-sm" style={{ color: "var(--mute)" }}>{term.trim().length >= 2 ? "Aucun quiz trouvé." : "Tu n'as pas encore publié de quiz."}</p>}
            <Link href={`/create?then=challenge${origin ? `&from=${origin}` : ""}`} className="btn btn-ghost">Créer un nouveau quiz</Link>
            {error && <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{error}</p>}
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="card flex items-center gap-3">
              <Check size={18} style={{ color: "var(--ok)" }} />
              <span className="min-w-0 flex-1"><b className="block truncate">{quiz.title}</b><span className="text-xs" style={{ color: "var(--mute)" }}>{quiz.category} · {quiz.question_count} questions</span></span>
              <button type="button" className="text-sm underline" onClick={() => setQuiz(null)}>Changer</button>
            </div>
            <label className="text-sm font-semibold">Titre du défi<input className="field mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
            <label className="text-sm font-semibold">Description (facultatif)<textarea className="field mt-1" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} /></label>
            <div>
              <p className="mb-1 text-sm font-semibold">Qui peut participer ?</p>
              <div className="seg" role="group"><button type="button" aria-pressed={visibility === "public"} onClick={() => setVisibility("public")}>Tout le monde</button><button type="button" aria-pressed={visibility === "invite"} onClick={() => setVisibility("invite")}>Sur invitation</button></div>
              <p className="mt-1 text-xs" style={{ color: "var(--mute)" }}>{visibility === "public" ? "Le défi apparaît dans l'onglet « Publics »." : "Seules les personnes que tu invites peuvent le voir et jouer."}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm font-semibold">Début<input type="datetime-local" className="field mt-1" value={starts} onChange={(e) => setStarts(e.target.value)} /></label>
              <label className="text-sm font-semibold">Fin<input type="datetime-local" className="field mt-1" value={ends} onChange={(e) => setEnds(e.target.value)} /></label>
            </div>
            <p className="-mt-2 text-xs" style={{ color: "var(--mute)" }}>Laisse vide : début immédiat, sans date limite.</p>
            <label className="text-sm font-semibold">Tentatives par joueur
              <select className="field mt-1" value={attempts} onChange={(e) => setAttempts(Number(e.target.value))}>{[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            {error && <p className="text-sm font-semibold" style={{ color: "var(--bad)" }}>{error}</p>}
            <button className="btn btn-brand" disabled={busy}>{busy ? "Création…" : "Lancer le défi"}</button>
          </form>
        )}
      </div>
    </>
  );
}
