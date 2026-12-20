"use client";
import { useEffect, useId, useRef, useState } from "react";

export type Serie = { name: string; color: string; values: number[]; dashed?: boolean };

const frDay = (iso: string, long = false) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: long ? "long" : "short", timeZone: "UTC" });

/** Plafond « propre » de l'axe (1, 2, 5 × 10ⁿ) et graduations régulières. */
function niceScale(max: number, steps = 4) {
  const m = Math.max(max, 1);
  const raw = m / steps;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  const top = Math.ceil(m / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}
const fmt = (n: number) => n.toLocaleString("fr-FR");

/** Graphique temporel : courbes ou barres, grille, axes, légende, infobulle au survol ou au toucher. */
export function Chart({ labels, series, kind = "line", height = 220, title }: {
  labels: string[]; series: Serie[]; kind?: "line" | "bars"; height?: number; title: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const gid = useId().replace(/:/g, "");
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(240, el.clientWidth)));
    ro.observe(el); setW(Math.max(240, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  const n = labels.length;
  const ml = 38, mr = 10, mt = 10, mb = 24;
  const iw = w - ml - mr, ih = height - mt - mb;
  const maxV = Math.max(0, ...series.flatMap((s) => s.values));
  const { top, ticks } = niceScale(kind === "bars" && series.length > 1 ? Math.max(...labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0)), 1) : maxV);
  const x = (i: number) => kind === "bars" ? ml + (iw / n) * (i + 0.5) : ml + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const y = (v: number) => mt + ih - (v / top) * ih;
  const bw = Math.max(2, Math.min(22, (iw / n) * 0.68));
  const every = Math.max(1, Math.ceil(n / (w < 400 ? 5 : 8)));

  function at(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = kind === "bars" ? Math.floor(((px - ml) / iw) * n) : Math.round(((px - ml) / iw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }
  const total = series.map((s) => `${s.name} : ${fmt(s.values.reduce((a, b) => a + b, 0))}`).join(", ");
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover) - 80, 4), w - 164);

  return (
    <div ref={box} className="relative w-full select-none">
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--mute)" }}>
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
      <svg width={w} height={height} role="img" aria-label={`${title}. Total sur la période — ${total}`} style={{ touchAction: "pan-y", display: "block" }}
        onPointerMove={at} onPointerDown={at} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
        <defs>
          {series.map((s, k) => (
            <linearGradient key={k} id={`${gid}-${k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity=".28" /><stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ml} x2={w - mr} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={ml - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mute)">{fmt(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (n - 1 - i) % every === 0 ? (
          <text key={l} x={x(i)} y={height - 6} textAnchor={i === n - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize={11} fill="var(--mute)">{frDay(l)}</text>
        ) : null)}

        {kind === "line" && series.map((s, k) => {
          const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
          return (
            <g key={s.name}>
              {k === 0 && n > 1 && <path d={`M${x(0)},${y(0)} L${pts.join(" L")} L${x(n - 1)},${y(0)} Z`} fill={`url(#${gid}-0)`} />}
              <polyline points={pts.join(" ")} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 4" : undefined} />
              {n <= 45 && s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 0} fill={s.color} stroke="var(--bg)" strokeWidth={2} />)}
            </g>
          );
        })}

        {kind === "bars" && labels.map((_, i) => {
          let acc = 0;
          return series.map((s) => {
            const v = s.values[i] ?? 0; const h = (v / top) * ih; const yy = y(acc + v); acc += v;
            return h > 0 ? <rect key={`${i}-${s.name}`} x={x(i) - bw / 2} y={yy} width={bw} height={Math.max(h, 1)} rx={series.length === 1 ? 3 : 1.5} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.45} /> : null;
          });
        })}

        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={mt} y2={mt + ih} stroke="var(--mute)" strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute z-10 min-w-[9.5rem] rounded-lg px-3 py-2 text-xs shadow-lg" style={{ left: tipLeft, top: 26, background: "var(--bg)", border: "1px solid var(--line)", color: "var(--ink)" }}>
          <p className="mb-1 font-semibold">{frDay(labels[hover], true)}</p>
          {series.map((s) => (
            <p key={s.name} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}</span>
              <b className="tabular-nums">{fmt(s.values[hover] ?? 0)}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Mini-courbe de tendance pour les cartes d'indicateurs. */
export function Spark({ values, color }: { values: number[]; color: string }) {
  const w = 96, h = 28, max = Math.max(...values, 1), n = values.length;
  const pts = values.map((v, i) => `${((w * i) / Math.max(n - 1, 1)).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} aria-hidden style={{ display: "block" }}><polyline points={pts} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
