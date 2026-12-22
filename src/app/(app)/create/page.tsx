"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Sparkles, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { CATEGORIES } from "@/lib/types";
import { confirmDialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui";
import { getUid } from "@/lib/session";
import { compressImage } from "@/lib/image";
import { sniffBlob } from "@/lib/filecheck";
import ThemePicker from "@/components/ThemePicker";
import { type ThemeId, isTheme } from "@/lib/quiz-themes";

type QDraft = { key: string; text: string; explanation: string; answers: string[]; correct: number };
const DRAFT = "qb:create-draft:v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const blank = (): QDraft => ({ key: crypto.randomUUID(), text: "", explanation: "", answers: ["", "", "", ""], correct: 0 });

export default function Create() {
  const router = useRouter();
  const [title, setTitle] = useState(""); const [description, setDescription] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]); const [difficulty, setDifficulty] = useState("moyen");
  const [timed, setTimed] = useState(false);
  const [theme, setTheme] = useState<ThemeId>("default");
  const [origin, setOrigin] = useState<string | null>(null); // conversation d'où l'on vient
  const [then, setThen] = useState<"challenge" | null>(null); // « créer un défi à partir d'un nouveau quiz »
  const [restored, setRestored] = useState(false);
  const submitting = useRef(false); const succeeded = useRef(false); const hydrated = useRef(false);
  const [bgFile, setBgFile] = useState<File | null>(null);
  const [bgPreview, setBgPreview] = useState<string | null>(null);
  const [qs, setQs] = useState<QDraft[]>([blank()]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [aiOpen, setAiOpen] = useState(true);
  const [aiMode, setAiMode] = useState<"idea" | "text">("idea");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiCount, setAiCount] = useState(10);
  const [aiChoices, setAiChoices] = useState(4);
  const [aiLang, setAiLang] = useState("français");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [aiDone, setAiDone] = useState(false);

  // Origine + brouillon : rien n'est perdu si l'on quitte la page (conversation, retour arrière, rechargement).
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const f = sp.get("from"); if (f && UUID.test(f)) setOrigin(f);
    if (sp.get("then") === "challenge") setThen("challenge");
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d && Array.isArray(d.qs) && d.qs.length && d.qs.every((q: QDraft) => q && typeof q.key === "string" && Array.isArray(q.answers)) && (d.title || d.qs.some((q: QDraft) => q.text))) {
        setTitle(String(d.title ?? "")); setDescription(String(d.description ?? ""));
        if (CATEGORIES.includes(d.category)) setCategory(d.category);
        if (["facile", "moyen", "difficile"].includes(d.difficulty)) setDifficulty(d.difficulty);
        setTimed(!!d.timed); if (isTheme(d.theme)) setTheme(d.theme);
        setQs(d.qs); setRestored(true);
      }
    } catch { /* brouillon illisible : on repart de zéro */ }
    hydrated.current = true;
  }, []);
  useEffect(() => {
    if (!hydrated.current || succeeded.current) return;
    const t = setTimeout(() => {
      try {
        if (title.trim() || qs.some((q) => q.text.trim())) localStorage.setItem(DRAFT, JSON.stringify({ title, description, category, difficulty, timed, theme, qs }));
        else localStorage.removeItem(DRAFT);
      } catch { /* stockage indisponible */ }
    }, 500);
    return () => clearTimeout(t);
  }, [title, description, category, difficulty, timed, theme, qs]);

  function resetDraft() {
    try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
    setTitle(""); setDescription(""); setCategory(CATEGORIES[0]); setDifficulty("moyen"); setTimed(false); setTheme("default"); setQs([blank()]); setRestored(false);
  }

  useEffect(() => {
    if (!bgFile) { setBgPreview(null); return; }
    const u = URL.createObjectURL(bgFile); setBgPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [bgFile]);

  function pickBg(f: File | null) {
    if (!f) return setBgFile(null);
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setError("Fond d'image : formats acceptés JPEG, PNG ou WebP.");
    if (f.size > 25 * 1024 * 1024) return setError("Cette image est trop lourde (25 Mo maximum).");
    setError(""); setBgFile(f);
  }

  const upd = (k: string, p: Partial<QDraft>) => setQs((a) => a.map((q) => (q.key === k ? { ...q, ...p } : q)));
  const move = (idx: number, d: number) => setQs((a) => { const b = [...a]; const j = idx + d; if (j < 0 || j >= b.length) return a; [b[idx], b[j]] = [b[j], b[idx]]; return b; });

  async function removeQuestion(q: QDraft) {
    const filled = q.text.trim() || q.explanation.trim() || q.answers.some((a) => a.trim());
    if (filled && !(await confirmDialog({ title: "Supprimer cette question ?", ok: "Supprimer", danger: true }))) return;
    setQs((a) => a.filter((x) => x.key !== q.key));
  }

  async function generate() {
    setAiMsg(""); setError("");
    const text = aiPrompt.trim();
    if (aiMode === "idea" && text.length < 3) return setAiMsg("Décris ton idée ou ton thème.");
    if (aiMode === "text" && text.length < 80) return setAiMsg("Colle un texte plus long (80 caractères minimum).");
    const hasContent = qs.some((q) => q.text.trim());
    if (hasContent && !(await confirmDialog({ title: "Remplacer les questions ?", message: "Les questions actuelles seront remplacées par celles de l'IA.", ok: "Remplacer", danger: true }))) return;
    setAiBusy(true);
    const { data, error } = await supabase.functions.invoke("generate-quiz", { body: { mode: aiMode, prompt: text, count: aiCount, choices: aiChoices, difficulty, language: aiLang } });
    setAiBusy(false);
    if (error) {
      let m = "La génération a échoué. Réessaie.";
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) m = j.error; } catch { /* corps illisible */ }
      return setAiMsg(m);
    }
    const g = data as { title: string; description: string; category: string; difficulty: string; partial?: boolean;
      questions: { text: string; answers: string[]; correct: number; explanation: string }[] };
    if (!g?.questions?.length) return setAiMsg("Aucune question générée. Reformule ta demande.");
    if (!title.trim()) setTitle(g.title);
    if (!description.trim()) setDescription(g.description ?? "");
    if (CATEGORIES.includes(g.category)) setCategory(g.category);
    setQs(g.questions.map((q) => ({ key: crypto.randomUUID(), text: q.text, explanation: q.explanation ?? "", answers: q.answers, correct: q.correct })));
    setAiDone(true);
    setAiMsg(g.partial ? `${g.questions.length} question(s) générée(s) (moins que demandé). Vérifie-les puis publie.` : `${g.questions.length} questions générées. Vérifie-les avant de publier : rien n'est publié automatiquement.`);
  }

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
    // Verrou : un double appui ne peut jamais publier deux fois le même quiz.
    if (submitting.current) return;
    submitting.current = true;
    try { await saveInner(publish); } finally { if (!succeeded.current) submitting.current = false; }
  }

  async function saveInner(publish: boolean) {
    const v = validate(publish); if (v) return setError(v);
    setBusy(true); setError("");
    const uid = await getUid();
    if (!uid) { setBusy(false); return setError("Session expirée."); }
    const quizId = crypto.randomUUID();
    let bgPath: string | null = null;
    if (bgFile) {
      // Image réduite avant l'envoi (1280 px) : chargement rapide dans le fil.
      const blob = await compressImage(bgFile);
      const real = await sniffBlob(blob, "image");
      if (!real || real === "image/gif") { setBusy(false); return setError("Ce fichier n'est pas une image valide (JPEG, PNG ou WebP)."); }
      const ext = real === "image/jpeg" ? "jpg" : real === "image/png" ? "png" : "webp";
      bgPath = `${uid}/${quizId}.${ext}`;
      const { error: up } = await supabase.storage.from("quiz-backgrounds").upload(bgPath, blob, { contentType: real, upsert: false, cacheControl: "31536000" });
      if (up) { setBusy(false); return setError(`Envoi de l'image impossible : ${up.message}`); }
    }
    const fail = async (msg: string) => {
      await supabase.from("quizzes").delete().eq("id", quizId);
      if (bgPath) await supabase.storage.from("quiz-backgrounds").remove([bgPath]);
      setError(msg); setBusy(false);
    };

    const { error: e1 } = await supabase.from("quizzes").insert({ id: quizId, creator_id: uid, title: title.trim(), description: description.trim() || null, category, difficulty, timed, bg_image_path: bgPath, theme });
    if (e1) return fail(e1.message);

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
      if (error) return fail(error.message); // rien n'est laissé à moitié : on peut réessayer sans doublon
    }
    succeeded.current = true;
    try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
    if (publish) {
      router.push(then === "challenge" ? `/defis/new?quiz=${quizId}${origin ? `&from=${origin}` : ""}`
        : origin ? `/messages/${origin}?share=quiz:${quizId}` : `/quiz/${quizId}`);
    } else router.push(origin ? `/messages/${origin}` : "/profile");
    router.refresh();
  }

  return (
    <>
    <PageHeader title="Créer un quiz" back={!!origin || !!then} />
    <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-8">

      {restored && (
        <div className="card mb-4 flex items-center gap-3 !p-3 text-sm" role="status">
          <span className="flex-1">Ton brouillon a été restauré.</span>
          <button className="font-semibold underline" onClick={resetDraft}>Recommencer</button>
        </div>
      )}
      {(origin || then) && <p className="mb-4 text-sm" style={{ color: "var(--mute)" }}>{then === "challenge" ? "Après la publication, tu pourras lancer un défi avec ce quiz." : "Après la publication, tu pourras le partager dans la conversation d'où tu viens."}</p>}
      <div className="card mb-5">
        <button className="flex min-h-9 w-full items-center justify-between font-bold" aria-expanded={aiOpen} onClick={() => setAiOpen(!aiOpen)}><span className="flex items-center gap-2"><Sparkles size={18} style={{ color: "var(--brand-ink)" }} />Générer avec l&apos;IA</span><span className="text-xs" style={{ color: "var(--mute)" }}>{aiOpen ? "Masquer" : "Afficher"}</span></button>
        {aiOpen && (
          <div className="mt-3 flex flex-col gap-3">
            <div className="seg">
              {(["idea", "text"] as const).map((m) => <button key={m} onClick={() => setAiMode(m)} aria-pressed={aiMode === m}>{m === "idea" ? "Une idée / un thème" : "Coller un texte"}</button>)}
            </div>
            <textarea className="field" rows={aiMode === "text" ? 7 : 3} value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} maxLength={aiMode === "text" ? 20000 : 600}
              placeholder={aiMode === "idea" ? "Ex. : les grandes inventions africaines, niveau moyen" : "Colle ici ton cours ou ton texte (20 000 caractères max)…"} />
            {aiMode === "text" && <p className="-mt-2 text-right text-xs" style={{ color: "var(--mute)" }}>{aiPrompt.length} / 20000</p>}
            <label className="text-sm">Nombre de questions : <b>{aiCount}</b>
              <input type="range" min={1} max={20} value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))} className="w-full accent-[#08C9D2]" /></label>
            <div className="flex gap-2">
              <select className="field" value={aiChoices} onChange={(e) => setAiChoices(Number(e.target.value))} aria-label="Propositions par question">{[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} propositions</option>)}</select>
              <select className="field" value={aiLang} onChange={(e) => setAiLang(e.target.value)} aria-label="Langue"><option>français</option><option>anglais</option><option>arabe</option></select>
            </div>
            <p className="text-xs" style={{ color: "var(--mute)" }}>Difficulté : « {difficulty} » (réglage ci-dessous).</p>
            <p className="text-xs" style={{ color: "var(--mute)" }}>Ton texte est envoyé à l&apos;IA de Google : n&apos;y mets aucune information personnelle. <a className="underline" href="/legal/ia" target="_blank">En savoir plus</a></p>
            <button className="btn btn-brand" onClick={generate} disabled={aiBusy}>{aiBusy ? "Génération en cours… (jusqu'à 1 min)" : aiDone ? "Relancer la génération" : "Générer"}</button>
            {aiMsg && <p className="text-sm" style={{ color: aiMsg.includes("générée") ? "var(--ok)" : "var(--accent)" }}>{aiMsg}</p>}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <input className="field" placeholder="Titre du quiz" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        <textarea className="field" placeholder="Description (facultatif)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        <div className="flex gap-2">
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
        <div className="seg" role="group" aria-label="Difficulté">{["facile", "moyen", "difficile"].map((d) => <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>{d}</button>)}</div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#08C9D2]" checked={timed} onChange={(e) => setTimed(e.target.checked)} /> Mode chronométré</label>
        <div>
          <p className="mb-1 text-sm font-semibold">Image d&apos;arrière-plan (facultatif)</p>
          {bgPreview ? (
            <div className="relative h-44 overflow-hidden rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={bgPreview} alt="Aperçu du fond" className="h-full w-full object-cover" />
              <div className="absolute inset-0 grid place-items-center p-4 text-center text-lg font-extrabold text-white" style={{ background: "linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.65))" }}>{title.trim() || "Aperçu de la question"}</div>
              <button type="button" className="icon-btn absolute right-2 top-2 bg-black/60 text-white" onClick={() => setBgFile(null)} aria-label="Retirer l'image"><X size={18} /></button>
            </div>
          ) : (
            <label className="grid min-h-24 cursor-pointer place-items-center rounded-xl border-2 border-dashed p-4 text-center text-sm" style={{ borderColor: "var(--line)", background: "var(--card)", color: "var(--mute)" }}>
              <span className="flex items-center gap-2"><ImagePlus size={20} />Ajouter une image de fond</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pickBg(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </div>

      <div className="mt-5"><ThemePicker value={theme} onChange={setTheme} title={title} /></div>

      <div className="mt-6 flex flex-col gap-4">
        {qs.map((q, idx) => (
          <div key={q.key} className="pop card">
            <div className="mb-2 flex items-center justify-between">
              <b>Question {idx + 1}</b>
              <div className="flex gap-1">
                <button className="icon-btn" onClick={() => move(idx, -1)} aria-label="Monter"><ArrowUp size={18} /></button>
                <button className="icon-btn" onClick={() => move(idx, 1)} aria-label="Descendre"><ArrowDown size={18} /></button>
                <button className="icon-btn" style={{ color: "var(--bad)" }} onClick={() => removeQuestion(q)} aria-label="Supprimer"><Trash2 size={18} /></button>
              </div>
            </div>
            <input className="field mb-2" placeholder="Énoncé" value={q.text} onChange={(e) => upd(q.key, { text: e.target.value })} maxLength={500} />
            {q.answers.map((a, ai) => (
              <div key={ai} className="mb-2 flex items-center gap-2">
                <input type="radio" name={`c-${q.key}`} checked={q.correct === ai} onChange={() => upd(q.key, { correct: ai })} aria-label="Bonne réponse" className="h-5 w-5 shrink-0 accent-[#08C9D2]" />
                <input className="field" placeholder={`Réponse ${ai + 1}`} value={a} onChange={(e) => upd(q.key, { answers: q.answers.map((x, k) => (k === ai ? e.target.value : x)) })} maxLength={200} />
                {q.answers.length > 2 && <button className="icon-btn !w-8" aria-label="Retirer la proposition" onClick={() => upd(q.key, { answers: q.answers.filter((_, k) => k !== ai), correct: q.correct === ai ? 0 : q.correct > ai ? q.correct - 1 : q.correct })}><X size={16} /></button>}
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
        {origin && <button className="btn btn-ghost" disabled={busy} onClick={() => router.push(`/messages/${origin}`)}>Annuler</button>}
        <button className="btn btn-ghost flex-1" disabled={busy} onClick={() => save(false)}>Brouillon</button>
        <button className="btn btn-brand flex-1" disabled={busy} onClick={() => save(true)}>{busy ? "…" : "Publier"}</button>
      </div>
    </div>
    </>
  );
}
