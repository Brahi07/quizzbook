"use client";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export function Logo({ size = 32 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/icons/logo.svg" alt="" width={size} height={size} />;
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-bold" style={{ width: size, height: size, fontSize: size * 0.4, background: "var(--brand-soft)", color: "var(--brand-ink)" }}>{name[0]?.toUpperCase()}</span>;
}

export function PageHeader({ title, back, children }: { title: string; back?: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-3" style={{ borderBottom: "1px solid var(--line)" }}>
      {back && <button className="icon-btn" onClick={() => router.back()} aria-label="Retour"><ArrowLeft size={22} /></button>}
      <h1 className={`min-w-0 flex-1 truncate text-lg font-bold ${back ? "" : "pl-2"}`}>{title}</h1>
      {children}
    </header>
  );
}

export function Loading() {
  return (
    <div role="status" className="grid flex-1 place-items-center p-8">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px]" style={{ borderColor: "var(--line)", borderTopColor: "var(--brand)" }} />
      <span className="sr-only">Chargement…</span>
    </div>
  );
}

export function EmptyState({ icon, title, text, children }: { icon?: React.ReactNode; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="pop flex flex-1 flex-col items-center justify-center gap-3 px-8 py-8 text-center">
      {icon && <span className="grid h-16 w-16 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}>{icon}</span>}
      <h2 className="text-lg font-bold">{title}</h2>
      {text && <p className="max-w-xs text-sm" style={{ color: "var(--mute)" }}>{text}</p>}
      {children}
    </div>
  );
}
