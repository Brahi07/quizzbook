"use client";
import { useRouter } from "next/navigation";
import { Lock, LogIn, UserPlus, X } from "lucide-react";

const WHAT: [string, string][] = [
  ["/defis", "Les défis"], ["/create", "La création de quiz"], ["/messages", "La messagerie"], ["/notifications", "Les notifications"],
  ["/profile", "Ton profil"], ["/settings", "Les paramètres"], ["/privacy", "La confidentialité"], ["/status", "Les statuts"], ["/u", "Les profils des joueurs"], ["/admin", "L'espace admin"],
];
const label = (path: string) => WHAT.find(([p]) => path.startsWith(p))?.[1] ?? "Cette fonctionnalité";

function useGo() {
  const router = useRouter();
  return (to: "/signup" | "/login") => router.push(`${to}?next=${encodeURIComponent(location.pathname + location.search)}`);
}

function Buttons({ onDone }: { onDone?: () => void }) {
  const go = useGo(); const router = useRouter();
  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      <button className="btn btn-brand" onClick={() => go("/signup")}><UserPlus size={18} />S&apos;inscrire</button>
      <button className="btn btn-ghost" onClick={() => go("/login")}><LogIn size={18} />Se connecter</button>
      <button className="text-sm underline" style={{ color: "var(--mute)" }} onClick={() => (onDone ? onDone() : router.push("/"))}>{onDone ? "Plus tard" : "Continuer sans compte"}</button>
    </div>
  );
}

/** Page affichée à un visiteur qui ouvre une fonctionnalité réservée aux membres. */
export default function GuestGate({ path, what }: { path?: string; what?: string }) {
  const w = what ?? label(path ?? "");
  return (
    <div className="pop flex flex-1 flex-col items-center justify-center gap-4 px-6 py-8 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Lock size={28} /></span>
      <h2 className="text-xl font-extrabold">{w} : compte requis</h2>
      <p className="max-w-xs text-sm" style={{ color: "var(--mute)" }}>
        Tu peux découvrir les quiz et y jouer sans compte. Pour cette fonctionnalité, inscris-toi gratuitement ou connecte-toi : c&apos;est rapide.
      </p>
      <Buttons />
    </div>
  );
}

/** Fenêtre proposée quand un visiteur touche un bouton réservé aux membres (aimer, défier, envoyer…). */
export function AuthPrompt({ action, onClose }: { action: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Compte requis">
      <button className="absolute inset-0 cursor-default" style={{ background: "rgba(0,0,0,.5)" }} aria-label="Fermer" onClick={onClose} />
      <div className="pop relative w-full max-w-sm rounded-t-2xl p-6 text-center sm:rounded-2xl" style={{ background: "var(--bg)", border: "1px solid var(--line)" }}>
        <button className="icon-btn absolute right-2 top-2" onClick={onClose} aria-label="Fermer"><X size={20} /></button>
        <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Lock size={24} /></span>
        <h2 className="text-lg font-extrabold">Un compte est nécessaire</h2>
        <p className="mb-4 mt-1 text-sm" style={{ color: "var(--mute)" }}>Pour {action}, inscris-toi gratuitement ou connecte-toi.</p>
        <div className="flex justify-center"><Buttons onDone={onClose} /></div>
      </div>
    </div>
  );
}
