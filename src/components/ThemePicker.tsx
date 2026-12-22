"use client";
import { Check } from "lucide-react";
import { THEME_LIST, type ThemeId, answerStyle, themeStyle } from "@/lib/quiz-themes";

/** Choix du thème d'un quiz : cartes de prévisualisation + aperçu en grand de la question. */
export default function ThemePicker({ value, onChange, title, label = "Choisir le thème de mon quiz" }: { value: ThemeId; onChange: (t: ThemeId) => void; title: string; label?: string }) {
  const style = themeStyle(value);
  const over = !!style;
  return (
    <div>
      <p className="mb-1 text-sm font-semibold">{label}</p>
      <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Thème du quiz">
        {THEME_LIST.map((t) => {
          const s = themeStyle(t.id);
          const on = value === t.id;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(t.id)} className="w-[92px] shrink-0 text-left">
              <span className="relative block h-[116px] overflow-hidden rounded-xl" style={{ ...(s ?? { background: "var(--card)", color: "var(--ink)" }), border: `2px solid ${on ? "var(--brand)" : "var(--line)"}` }}>
                <span className="absolute inset-x-2 top-3 block text-[11px] font-extrabold leading-tight">Question ?</span>
                <span className="absolute inset-x-2 top-[38px] block h-3.5 rounded" style={answerStyle(!!s, "idle")} />
                <span className="absolute inset-x-2 top-[58px] block h-3.5 rounded" style={answerStyle(!!s, "idle")} />
                <span className="absolute inset-x-2 top-[78px] block h-3.5 rounded" style={answerStyle(!!s, "right")} />
                {on && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full" style={{ background: "var(--brand)", color: "var(--on-brand)" }}><Check size={13} strokeWidth={3} /></span>}
              </span>
              <span className="mt-1 block truncate text-center text-xs font-semibold">{t.name}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 overflow-hidden rounded-xl p-4" style={{ ...(style ?? { background: "var(--card)" }), border: "1px solid var(--line)" }} aria-label="Aperçu du thème">
        <p className="text-xs font-semibold" style={{ color: "var(--mute)" }}>Aperçu</p>
        <p className="mt-1 break-words text-lg font-extrabold leading-snug">{title.trim() || "Quelle est la capitale du Burkina Faso ?"}</p>
        <div className="mt-3 flex flex-col gap-2">
          {["Ouagadougou", "Bobo-Dioulasso", "Koudougou"].map((a, i) => (
            <span key={a} className="rounded-xl px-3.5 py-2.5 text-sm font-semibold" style={answerStyle(over, i === 0 ? "right" : "idle")}>{a}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
