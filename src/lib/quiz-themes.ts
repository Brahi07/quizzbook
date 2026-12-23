import type { CSSProperties } from "react";

// Thèmes visuels des quiz : purement décoratifs (couleurs + motif SVG léger intégré, aucune image à télécharger).
export type ThemeId = "default" | "ocean" | "nature" | "energie" | "nuit" | "royal" | "passion" | "minimal" | "espace" | "afrique" | "tech";

type Def = { id: ThemeId; name: string; bg: string; bg2: string; ink: string; dark: boolean; size: number; svg: string };

const W = (op: number) => `fill="none" stroke="#fff" stroke-opacity="${op}" stroke-width="2"`;
const star = (x: number, y: number, r: number, o: number) => `<path d="M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z" fill="#fff" fill-opacity="${o}"/>`;

const DEFS: Def[] = [
  { id: "ocean", name: "Océan", bg: "#0B6E76", bg2: "#0E8C94", ink: "#FFFFFF", dark: true, size: 60,
    svg: `<path d="M0 15Q15 5 30 15T60 15" ${W(0.17)}/><path d="M-30 30Q-15 20 0 30T30 30T60 30T90 30" ${W(0.1)}/>` },
  { id: "nature", name: "Nature", bg: "#1C5E36", bg2: "#277A47", ink: "#FFFFFF", dark: true, size: 72,
    svg: `<path d="M10 44C10 26 24 14 40 14C40 32 28 44 10 44Z" fill="#fff" fill-opacity=".1"/><path d="M12 42L34 18" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/><path d="M52 70C52 60 58 54 66 54C66 63 60 70 52 70Z" fill="#fff" fill-opacity=".08"/>` },
  { id: "energie", name: "Énergie", bg: "#F59E0B", bg2: "#FBBF24", ink: "#2B1700", dark: false, size: 44,
    svg: `<path d="M0 24L22 2L44 24" fill="none" stroke="#7C2D12" stroke-opacity=".15" stroke-width="4"/><path d="M0 44L22 22L44 44" fill="none" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="4"/>` },
  { id: "nuit", name: "Nuit", bg: "#0F1B3D", bg2: "#17306A", ink: "#FFFFFF", dark: true, size: 140,
    svg: `${star(20, 24, 5, 0.55)}${star(96, 70, 3.5, 0.4)}<circle cx="60" cy="18" r="1.4" fill="#fff" fill-opacity=".5"/><circle cx="118" cy="30" r="1.2" fill="#fff" fill-opacity=".4"/><circle cx="34" cy="96" r="1.3" fill="#fff" fill-opacity=".45"/><circle cx="76" cy="124" r="1.5" fill="#fff" fill-opacity=".4"/>${star(124, 118, 4, 0.45)}` },
  { id: "royal", name: "Royal", bg: "#14275C", bg2: "#1F3F95", ink: "#FFFFFF", dark: true, size: 48,
    svg: `<path d="M24 2L46 24L24 46L2 24Z" fill="none" stroke="#D4AF37" stroke-opacity=".34" stroke-width="1.5"/><circle cx="24" cy="24" r="2.2" fill="#D4AF37" fill-opacity=".55"/>` },
  { id: "passion", name: "Passion", bg: "#B3202A", bg2: "#8F1720", ink: "#FFFFFF", dark: true, size: 60,
    svg: `<path d="M2 58L30 4L58 58Z" ${W(0.17)}/><path d="M30 58L44 32L58 58Z" fill="#fff" fill-opacity=".07"/>` },
  { id: "minimal", name: "Minimaliste", bg: "#F7F9FB", bg2: "#EAF0F4", ink: "#172B3A", dark: false, size: 24,
    svg: `<circle cx="12" cy="12" r="1.3" fill="#172B3A" fill-opacity=".14"/>` },
  { id: "espace", name: "Espace", bg: "#0A1330", bg2: "#1B1752", ink: "#FFFFFF", dark: true, size: 170,
    svg: `${star(22, 28, 4, 0.5)}${star(130, 110, 3, 0.4)}<circle cx="80" cy="20" r="1.2" fill="#fff" fill-opacity=".5"/><circle cx="40" cy="120" r="1.3" fill="#fff" fill-opacity=".4"/><circle cx="120" cy="52" r="9" fill="#8B9BFF" fill-opacity=".22"/><ellipse cx="120" cy="52" rx="20" ry="5.5" fill="none" stroke="#8B9BFF" stroke-opacity=".32" stroke-width="1.5" transform="rotate(-18 120 52)"/><circle cx="60" cy="150" r="1.4" fill="#fff" fill-opacity=".45"/>` },
  { id: "afrique", name: "Afrique", bg: "#8E3318", bg2: "#A8431E", ink: "#FFF7E6", dark: true, size: 56,
    svg: `<path d="M0 12L14 0L28 12L42 0L56 12" fill="none" stroke="#F2B33D" stroke-opacity=".42" stroke-width="3"/><path d="M28 30L38 40L28 50L18 40Z" fill="#2E8B57" fill-opacity=".42"/><rect x="2" y="26" width="6" height="6" fill="#F2B33D" fill-opacity=".38"/><rect x="48" y="26" width="6" height="6" fill="#F2B33D" fill-opacity=".38"/>` },
  { id: "tech", name: "Technologie", bg: "#0B2F4A", bg2: "#0A4A63", ink: "#FFFFFF", dark: true, size: 80,
    svg: `<path d="M0 20H30V48H60V68H80" fill="none" stroke="#08C9D2" stroke-opacity=".3" stroke-width="1.5"/><circle cx="30" cy="20" r="3" fill="#08C9D2" fill-opacity=".5"/><circle cx="60" cy="48" r="3" fill="#08C9D2" fill-opacity=".45"/><path d="M50 0V14H80" fill="none" stroke="#08C9D2" stroke-opacity=".2" stroke-width="1.5"/><rect x="6" y="60" width="4" height="4" fill="#08C9D2" fill-opacity=".4"/>` },
];

export const DEFAULT_THEME: ThemeId = "default";
export const THEME_LIST: { id: ThemeId; name: string }[] = [{ id: "default", name: "Classique" }, ...DEFS.map((d) => ({ id: d.id, name: d.name }))];
const byId = new Map(DEFS.map((d) => [d.id as string, d]));

export const isTheme = (v: unknown): v is ThemeId => typeof v === "string" && (v === "default" || byId.has(v));
export const themeName = (id?: string | null) => THEME_LIST.find((t) => t.id === id)?.name ?? "Classique";

const urlCache = new Map<string, string>();
function pattern(d: Def) {
  let u = urlCache.get(d.id);
  if (!u) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d.size}" height="${d.size}" viewBox="0 0 ${d.size} ${d.size}">${d.svg}</svg>`;
    u = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    urlCache.set(d.id, u);
  }
  return u;
}

/** Style d'un thème (fond, motif, couleurs de texte). Renvoie undefined pour le thème par défaut : l'apparence de l'application reste inchangée. */
export function themeStyle(id?: string | null): CSSProperties | undefined {
  const d = id ? byId.get(id) : undefined;
  if (!d) return undefined;
  return {
    backgroundColor: d.bg,
    backgroundImage: `${pattern(d)}, linear-gradient(165deg, ${d.bg} 0%, ${d.bg2} 100%)`,
    backgroundSize: `${d.size}px ${d.size}px, 100% 100%`,
    color: d.ink,
    "--ink": d.ink,
    "--mute": d.dark ? "rgba(255,255,255,.8)" : "rgba(23,43,58,.74)",
    "--line": d.dark ? "rgba(255,255,255,.28)" : "rgba(23,43,58,.2)",
    "--card": d.dark ? "rgba(255,255,255,.16)" : "rgba(23,43,58,.09)",
    "--brand-soft": d.dark ? "rgba(255,255,255,.2)" : "rgba(23,43,58,.1)",
    "--brand-ink": d.ink,
  } as CSSProperties;
}

// Couleurs de validation fixes : identiques quel que soit le thème et le mode clair / sombre.
export const VALID = {
  rightBg: "#D9F5E6", rightBorder: "#127A4B", rightInk: "#0B3D26",
  wrongBg: "#FCE1E3", wrongBorder: "#C62F36", wrongInk: "#5C1218",
};
export type AnswerState = "picked" | "idle" | "right" | "wrong" | "dim";

/** Style d'une proposition de réponse. `over` = affichée sur une image ou un thème : panneau clair opaque, texte toujours lisible. */
export function answerStyle(over: boolean, state: AnswerState): CSSProperties {
  if (state === "right") return over ? { background: VALID.rightBg, color: VALID.rightInk, border: `1.5px solid ${VALID.rightBorder}` } : { background: "var(--ok-soft)", border: "1.5px solid var(--ok)" };
  if (state === "wrong") return over ? { background: VALID.wrongBg, color: VALID.wrongInk, border: `1.5px solid ${VALID.wrongBorder}` } : { background: "var(--bad-soft)", border: "1.5px solid var(--bad)" };
  // Réponse touchée, en attente de la correction : visible tout de suite.
  if (state === "picked") return over ? { background: "#FFF3C4", color: "#172B3A", border: "2px solid #E0A800" } : { background: "var(--brand-soft)", border: "2px solid var(--brand)" };
  const base: CSSProperties = over
    ? { background: "rgba(255,255,255,.95)", color: "#172B3A", border: "1.5px solid rgba(23,43,58,.16)" }
    : { background: "var(--card)", border: "1.5px solid var(--line)" };
  return state === "dim" ? { ...base, opacity: 0.55 } : base;
}
export const rightBadge = (over: boolean) => (over ? VALID.rightBorder : "var(--ok)");
export const wrongBadge = (over: boolean) => (over ? VALID.wrongBorder : "var(--bad)");
