"use client";
import { useEffect, useState } from "react";
import { ImagePlus, Plus, X } from "lucide-react";
import ThemePicker from "@/components/ThemePicker";
import { Avatar } from "@/components/ui";
import { AUDIENCE_LABELS, SPECIALTIES, TIMEZONES, type AgentConfig } from "@/lib/agents";

const DAYS = ["L", "M", "M", "J", "V", "S", "D"];
const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card flex flex-col gap-3"><h2 className="font-bold">{title}</h2>{children}</section>;
}
function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1 text-sm" style={{ color: "var(--mute)" }}>{text}{children}</label>;
}

export default function AgentForm({ initial, photoUrl, backgroundUrl, submitLabel, onSubmit }: {
  initial: AgentConfig; photoUrl?: string | null; backgroundUrl?: string | null; submitLabel: string;
  /** background : un fichier = nouvelle image ; null = retirer l'image ; undefined = ne rien changer. */
  onSubmit: (c: AgentConfig, photo: File | null, background: File | null | undefined) => Promise<void>;
}) {
  const [c, setC] = useState<AgentConfig>(initial);
  const [subs, setSubs] = useState(initial.subtopics.join(", "));
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bg, setBg] = useState<File | null | undefined>(undefined);
  const [bgPreview, setBgPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = <K extends keyof AgentConfig>(k: K, v: AgentConfig[K]) => setC((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!photo) return setPreview(null);
    const u = URL.createObjectURL(photo);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);

  useEffect(() => {
    if (!bg) return setBgPreview(null);
    const u = URL.createObjectURL(bg);
    setBgPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [bg]);
  const bgShown = bg === null ? null : bgPreview ?? backgroundUrl ?? null;

  function pickBg(f: File | null) {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setMsg({ ok: false, t: "Image de fond : formats acceptés JPEG, PNG ou WebP." });
    if (f.size > 25 * 1024 * 1024) return setMsg({ ok: false, t: "Cette image est trop lourde (25 Mo maximum)." });
    setMsg(null); setBg(f);
  }

  const windowError = `L'heure de fin (${c.window_end}) doit être après l'heure de début (${c.window_start}). Pour toute la journée, choisis 00:00 à 23:59.`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // La base impose début < fin. En mode « heures fixes » la plage ne sert pas : on n'envoie jamais de valeurs incohérentes.
    const badWindow = c.window_start >= c.window_end;
    if (c.schedule_mode === "auto" && badWindow) return setMsg({ ok: false, t: windowError });
    setMsg(null); setBusy(true);
    try {
      await onSubmit({ ...c, ...(badWindow ? { window_start: "08:00", window_end: "21:00" } : {}), subtopics: subs.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20), fixed_times: c.fixed_times.filter(Boolean) }, photo, bg);
      setPhoto(null); setBg(undefined); setMsg({ ok: true, t: "Enregistré." });
    } catch (err) { setMsg({ ok: false, t: err instanceof Error ? err.message : "Erreur" }); }
    setBusy(false);
  }

  const num = (k: "quizzes_per_day" | "questions_per_quiz" | "max_attempts" | "max_attempts_per_day", min: number, max: number) => (
    <input className="field" type="number" inputMode="numeric" min={min} max={max} required value={c[k]} onChange={(e) => set(k, Number(e.target.value))} />
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Section title="Identité">
        <label className="flex cursor-pointer items-center gap-3">
          <Avatar name={c.name || "?"} url={preview ?? photoUrl} size={64} />
          <span className="btn btn-ghost text-sm"><ImagePlus size={16} />Choisir une photo</span>
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        </label>
        <Label text="Nom de l'agent"><input className="field" required minLength={2} maxLength={30} value={c.name} onChange={(e) => set("name", e.target.value)} placeholder="Dr Bio" /></Label>
        <Label text="Identifiant public (facultatif, 3 à 12 caractères)">
          <span className="flex items-center gap-2"><b>QB-</b><input className="field" maxLength={12} value={c.handle} onChange={(e) => set("handle", e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} placeholder="DRBIO" /></span>
        </Label>
        <Label text="Présentation visible sur son profil"><textarea className="field" rows={2} maxLength={300} value={c.bio} onChange={(e) => set("bio", e.target.value)} placeholder="Des quiz de SVT chaque jour. Compte géré par intelligence artificielle." /></Label>
      </Section>

      <Section title="Spécialité et consignes">
        <Label text="Spécialité (libre)">
          <input className="field" list="specialties" required minLength={2} maxLength={80} value={c.specialty} onChange={(e) => set("specialty", e.target.value)} />
          <datalist id="specialties">{SPECIALTIES.map((s) => <option key={s} value={s} />)}</datalist>
        </Label>
        <Label text="Personnalité et consignes (utilisées à chaque génération)"><textarea className="field" rows={5} maxLength={4000} value={c.persona} onChange={(e) => set("persona", e.target.value)} placeholder="Tu es un professeur de SVT. Tu crées des quiz pédagogiques et progressifs…" /></Label>
        <Label text="Sous-thèmes à privilégier (séparés par des virgules)"><input className="field" value={subs} onChange={(e) => setSubs(e.target.value)} placeholder="anatomie, génétique, écologie" /></Label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={c.use_web} onChange={(e) => set("use_web", e.target.checked)} />
          <span>Rechercher sur le web avant de générer<br /><span style={{ color: "var(--mute)" }}>Pour le football, l&apos;actualité, le cinéma. Consomme un appel IA de plus.</span></span>
        </label>
      </Section>

      <Section title="Production">
        <div className="grid grid-cols-2 gap-3">
          <Label text="Quiz par jour">{c.schedule_mode === "fixed" ? <input className="field" disabled value={c.fixed_times.length} /> : num("quizzes_per_day", 1, 20)}</Label>
          <Label text="Questions par quiz">{num("questions_per_quiz", 3, 30)}</Label>
          <Label text="Difficulté"><select className="field" value={c.difficulty} onChange={(e) => set("difficulty", e.target.value)}><option value="facile">Facile</option><option value="moyen">Intermédiaire</option><option value="difficile">Difficile</option><option value="mixte">Mélange</option></select></Label>
          <Label text="Public"><select className="field" value={c.audience} onChange={(e) => set("audience", e.target.value)}>{Object.entries(AUDIENCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Label>
          <Label text="Propositions"><select className="field" value={c.choices_per_question} onChange={(e) => set("choices_per_question", Number(e.target.value))}>{[2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></Label>
          <Label text="Langue"><input className="field" required value={c.language} onChange={(e) => set("language", e.target.value)} /></Label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.explanations} onChange={(e) => set("explanations", e.target.checked)} />Expliquer les bonnes réponses</label>
      </Section>

      <Section title="Apparence des quiz">
        <div className="flex flex-col gap-2">
          <span className="text-sm" style={{ color: "var(--mute)" }}>Image de fond (remplace les thèmes)</span>
          {bgShown && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bgShown} alt="Image de fond de l'agent" className="h-40 w-full rounded-xl object-cover" />
          )}
          <div className="flex gap-2">
            <label className="btn btn-ghost flex-1 cursor-pointer text-sm">
              <ImagePlus size={16} />{bgShown ? "Changer l'image" : "Choisir une image"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pickBg(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            </label>
            {bgShown && <button type="button" className="btn btn-ghost text-sm" onClick={() => setBg(backgroundUrl ? null : undefined)}><X size={16} />Retirer</button>}
          </div>
        </div>
        {bgShown ? (
          <p className="text-sm" style={{ color: "var(--mute)" }}>Tous les nouveaux quiz de cet agent utiliseront cette image. Retire-la pour revenir aux thèmes.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(["fixed", "auto"] as const).map((m) => <button key={m} type="button" aria-pressed={c.theme_mode === m} className={`btn text-sm ${c.theme_mode === m ? "btn-brand" : "btn-ghost"}`} onClick={() => set("theme_mode", m)}>{m === "fixed" ? "Thème unique" : "Au choix de l'agent"}</button>)}
            </div>
            {c.theme_mode === "fixed"
              ? <ThemePicker value={c.theme} onChange={(t) => set("theme", t)} title="" label="Thème de tous ses quiz" />
              : <p className="text-sm" style={{ color: "var(--mute)" }}>L&apos;agent choisit un thème adapté au sujet à chaque publication.</p>}
          </>
        )}
      </Section>

      <Section title="Calendrier">
        <div className="grid grid-cols-2 gap-2">
          {(["fixed", "auto"] as const).map((m) => <button key={m} type="button" aria-pressed={c.schedule_mode === m} className={`btn text-sm ${c.schedule_mode === m ? "btn-brand" : "btn-ghost"}`} onClick={() => set("schedule_mode", m)}>{m === "fixed" ? "Heures fixes" : "Automatique"}</button>)}
        </div>
        {c.schedule_mode === "fixed" ? (
          <div className="flex flex-col gap-2">
            {c.fixed_times.map((t, i) => (
              <div key={i} className="flex gap-2">
                <input className="field" type="time" required value={t} onChange={(e) => set("fixed_times", c.fixed_times.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`Horaire ${i + 1}`} />
                <button type="button" className="icon-btn" aria-label="Supprimer cet horaire" onClick={() => set("fixed_times", c.fixed_times.filter((_, k) => k !== i))}><X size={18} /></button>
              </div>
            ))}
            {c.fixed_times.length < 20 && <button type="button" className="btn btn-ghost text-sm" onClick={() => set("fixed_times", [...c.fixed_times, "12:00"])}><Plus size={16} />Ajouter un horaire</button>}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-3">
              <Label text="Début"><input className="field" type="time" required value={c.window_start} onChange={(e) => set("window_start", e.target.value)} /></Label>
              <Label text="Fin (le même jour)"><input className="field" type="time" required value={c.window_end} onChange={(e) => set("window_end", e.target.value)} /></Label>
            </div>
            {c.window_start >= c.window_end && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{windowError}</p>}
            <button type="button" className="btn btn-ghost text-sm" onClick={() => setC((x) => ({ ...x, window_start: "00:00", window_end: "23:59" }))}>Toute la journée</button>
          </div>
        )}
        <div className="flex justify-between gap-1" role="group" aria-label="Jours de publication">
          {DAYS.map((d, i) => {
            const on = c.days.includes(i + 1);
            return <button key={i} type="button" aria-label={DAY_NAMES[i]} aria-pressed={on} className={`btn min-w-0 flex-1 !px-0 text-sm ${on ? "btn-brand" : "btn-ghost"}`} onClick={() => set("days", on ? c.days.filter((x) => x !== i + 1) : [...c.days, i + 1].sort())}>{d}</button>;
          })}
        </div>
        <Label text="Fuseau horaire"><select className="field" value={c.timezone} onChange={(e) => set("timezone", e.target.value)}>{[...new Set([c.timezone, ...TIMEZONES])].map((z) => <option key={z}>{z}</option>)}</select></Label>
        <div className="flex flex-col gap-2">
          <span className="text-sm" style={{ color: "var(--mute)" }}>Périodes d&apos;inactivité</span>
          {c.pauses.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className="field" type="date" required value={p.from} onChange={(e) => set("pauses", c.pauses.map((x, k) => (k === i ? { ...x, from: e.target.value } : x)))} aria-label="Du" />
              <input className="field" type="date" required value={p.to} min={p.from} onChange={(e) => set("pauses", c.pauses.map((x, k) => (k === i ? { ...x, to: e.target.value } : x)))} aria-label="Au" />
              <button type="button" className="icon-btn" aria-label="Supprimer la période" onClick={() => set("pauses", c.pauses.filter((_, k) => k !== i))}><X size={18} /></button>
            </div>
          ))}
          {c.pauses.length < 12 && <button type="button" className="btn btn-ghost text-sm" onClick={() => set("pauses", [...c.pauses, { from: "", to: "" }])}><Plus size={16} />Ajouter une période</button>}
        </div>
      </Section>

      <Section title="Limites">
        <div className="grid grid-cols-2 gap-3">
          <Label text="Essais par quiz">{num("max_attempts", 1, 6)}</Label>
          <Label text="Essais par jour">{num("max_attempts_per_day", 1, 100)}</Label>
        </div>
      </Section>

      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "var(--ok)" : "var(--bad)" }}>{msg.t}</p>}
      <button className="btn btn-brand" disabled={busy}>{busy ? "Patiente…" : submitLabel}</button>
    </form>
  );
}
