"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { CATEGORIES } from "@/lib/types";

type QDraft = { key: string; text: string; explanation: string; answers: string[]; correct: number };
const blank = (): QDraft => ({ key: crypto.randomUUID(), text: "", explanation: "", answers: ["", "", "", ""], correct: 0 });

export default function Create() {
  const router = useRouter();
  const [title, setTitle] = useState(""); const [description, setDescription] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]); const [difficulty, setDifficulty] = useState("moyen");
  const [timed, setTimed] = useState(false);
  const [qs, setQs] = useState<QDraft[]>([blank()]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");

  const upd = (k: string, p: Partial<QDraft>) => setQs((a) => a.map((q) => (q.key === k ? { ...q, ...p } : q)));
  const move = (idx: number, d: number) => setQs((a) => { const b = [...a]; const j = idx + d; if (j < 0 || j >= b.length) return a; [b[idx], b[j]] = [b[j], b[idx]]; return b; });

  function validate(publish: boolean) {
    if (title.trim().length < 3) return "Le titre doit faire au moins 3 caractères.";
    if (publish) {
      if (!qs.length) return "Ajoute au moins une question.";
      for (const [i, q] of qs.entries()) {
        if (!q.text.trim()) return `Question ${i + 1} : l'énoncé est vide.`;
        const filled = q.answers.map((a) => a.trim()).filter(Boolean);
        if (filled.length < 2) return `Question ${i + 1} : il faut au moins 2 réponses.`;
        if (!q.answers[q.correct].trim()) return `Question ${i + 1} : la bonne réponse est vide.`;
      }
    }
    return "";
  }

  async function save(publish: boolean) {
    const v = validate(publish); if (v) return setError(v);
    setBusy(true); setError("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBusy(false); return setError("Session expirée."); }
    const quizId = crypto.randomUUID();
    const fail = async (msg: string) => { await supabase.from("quizzes").delete().eq("id", quizId); setError(msg); setBusy(false); };

    const { error: e1 } = await supabase.from("quizzes").insert({ id: quizId, creator_id: user.id, title: title.trim(), description: description.trim() || null, category, difficulty, timed });
    if (e1) { setBusy(false); return setError(e1.message); }

    const valid = qs.filter((q) => q.text.trim());
    const qRows = valid.map((q, i) => ({ id: q.key, quiz_id: quizId, position: i + 1, text: q.text.trim(), explanation: q.explanation.trim() || null }));
    if (qRows.length) { const { error } = await supabase.from("quiz_questions").insert(qRows); if (error) return fail(error.message); }

    const aRows: { id: string; question_id: string; position: number; text: string }[] = [];
    const kRows: { question_id: string; answer_id: string }[] = [];
    valid.forEach((q) => {
      let pos = 0;
      q.answers.forEach((t, idx) => {
        if (!t.trim()) return;
        const id = crypto.randomUUID(); pos++;
        aRows.push({ id, question_id: q.key, position: pos, text: t.trim() });
        if (idx === q.correct) kRows.push({ question_id: q.key, answer_id: id });
      });
    });
    if (aRows.length) { const { error } = await supabase.from("quiz_answers").insert(aRows); if (error) return fail(error.message); }
    if (kRows.length) { const { error } = await supabase.from("quiz_answer_keys").insert(kRows); if (error) return fail(error.message); }

    if (publish) {
      const { error } = await supabase.rpc("publish_quiz", { p_quiz_id: quizId });
      if (error) { setBusy(false); return setError(error.message); }
      router.push(`/quiz/${quizId}`);
    } else { router.push("/profile"); }
    router.refresh();
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5 pb-8">
      <h1 className="mb-4 text-2xl font-black">Créer un quiz</h1>
      <div className="flex flex-col gap-3">
        <input className="field" placeholder="Titre du quiz" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        <textarea className="field" placeholder="Description (facultatif)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        <div className="flex gap-2">
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <select className="field" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option>facile</option><option>moyen</option><option>difficile</option></select>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /> Mode chronométré</label>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        {qs.map((q, idx) => (
          <div key={q.key} className="pop rounded-2xl p-4" style={{ background: "var(--card)", border: "1px solid var(--line)" }}>
            <div className="mb-2 flex items-center justify-between">
              <b>Question {idx + 1}</b>
              <div className="flex gap-1">
                <button className="p-2" onClick={() => move(idx, -1)} aria-label="Monter"><ArrowUp size={18} /></button>
                <button className="p-2" onClick={() => move(idx, 1)} aria-label="Descendre"><ArrowDown size={18} /></button>
                <button className="p-2" onClick={() => setQs((a) => a.filter((x) => x.key !== q.key))} aria-label="Supprimer"><Trash2 size={18} /></button>
              </div>
            </div>
            <input className="field mb-2" placeholder="Énoncé" value={q.text} onChange={(e) => upd(q.key, { text: e.target.value })} maxLength={500} />
            {q.answers.map((a, ai) => (
              <div key={ai} className="mb-2 flex items-center gap-2">
                <input type="radio" name={`c-${q.key}`} checked={q.correct === ai} onChange={() => upd(q.key, { correct: ai })} aria-label="Bonne réponse" />
                <input className="field" placeholder={`Réponse ${ai + 1}`} value={a} onChange={(e) => upd(q.key, { answers: q.answers.map((x, k) => (k === ai ? e.target.value : x)) })} maxLength={200} />
              </div>
            ))}
            <button className="mb-2 text-sm underline" style={{ color: "var(--mute)" }} onClick={() => upd(q.key, { answers: [...q.answers, ""] })}>+ Ajouter une proposition</button>
            <input className="field" placeholder="Explication (facultatif)" value={q.explanation} onChange={(e) => upd(q.key, { explanation: e.target.value })} maxLength={500} />
          </div>
        ))}
        <button className="btn btn-ghost" onClick={() => setQs([...qs, blank()])}><Plus size={18} />Ajouter une question</button>
      </div>

      {error && <p className="mt-4 text-sm" style={{ color: "var(--bad)" }}>{error}</p>}
      <div className="mt-6 flex gap-2">
        <button className="btn btn-ghost flex-1" disabled={busy} onClick={() => save(false)}>Brouillon</button>
        <button className="btn btn-brand flex-1" disabled={busy} onClick={() => save(true)}>{busy ? "…" : "Publier"}</button>
      </div>
    </div>
  );
}
