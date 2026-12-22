"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import ConsentCheck from "@/components/ConsentForm";
import InstallButton from "@/components/InstallButton";
import { safeNext } from "@/lib/safe-next";
import { Logo } from "@/components/ui";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [adult, setAdult] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setInfo("");
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { username } } });
      if (error) setError(error.message);
      else {
        // Le compte est auto-confirmé en base : on ouvre la session tout de suite si le serveur n'en a pas renvoyé.
        if (!data.session) {
          const { error: e2 } = await supabase.auth.signInWithPassword({ email, password });
          if (e2) { setBusy(false); return setError("Compte créé, mais la connexion automatique a échoué. Connecte-toi."); }
        }
        // En cas d'échec, l'écran d'acceptation s'affichera à l'entrée de l'application.
        await supabase.rpc("accept_legal", { p_adult: adult });
        router.replace(next); router.refresh();
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError("E-mail ou mot de passe incorrect.");
      else { router.replace(next); router.refresh(); }
    }
    setBusy(false);
  }

  async function oauth(provider: "google" | "apple") {
    await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
  }

  async function reset() {
    if (!email) return setError("Saisis ton e-mail d'abord.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/profile` });
    if (error) setError(error.message); else setInfo("E-mail de réinitialisation envoyé.");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-5 py-10">
      <div className="text-center">
        <div className="mb-2 flex justify-center"><Logo size={64} /></div>
        <h1 className="text-3xl font-extrabold tracking-tight">QuizzBook</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--mute)" }}>Le savoir devient un jeu.</p>
        <InstallButton className="mt-3" />
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3 pop">
        {mode === "signup" && (
          <input className="field" placeholder="Pseudo" value={username} onChange={(e) => setUsername(e.target.value)} minLength={2} maxLength={30} required />
        )}
        <input className="field" type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <input className="field" type="password" placeholder="Mot de passe (6 caractères min.)" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required autoComplete={mode === "login" ? "current-password" : "new-password"} />
        {mode === "signup" && <ConsentCheck checked={adult} onChange={setAdult} />}
        {error && <p className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>}
        {info && <p className="text-sm" style={{ color: "var(--accent)" }}>{info}</p>}
        <button className="btn btn-brand" disabled={busy}>{busy ? "…" : mode === "login" ? "Se connecter" : "Créer mon compte"}</button>
        {mode === "login" && <button type="button" onClick={reset} className="text-sm underline" style={{ color: "var(--mute)" }}>Mot de passe oublié ?</button>}
      </form>
      <div className="flex items-center gap-3 text-xs" style={{ color: "var(--mute)" }}><hr className="flex-1" style={{ borderColor: "var(--line)" }} />ou<hr className="flex-1" style={{ borderColor: "var(--line)" }} /></div>
      <div className="flex flex-col gap-2">
        <button className="btn btn-ghost" onClick={() => oauth("google")}>Continuer avec Google</button>
        <button className="btn btn-ghost" onClick={() => oauth("apple")}>Continuer avec Apple</button>
      </div>
      <p className="text-center text-xs" style={{ color: "var(--mute)" }}><Link className="underline" href="/legal">Conditions, confidentialité et mentions légales</Link></p>
      <Link href="/" className="-mt-2 text-center text-sm font-semibold underline">Continuer sans compte</Link>
      <p className="text-center text-sm" style={{ color: "var(--mute)" }}>
        {mode === "login" ? <>Pas encore de compte ? <Link className="underline" href="/signup">Inscris-toi</Link></> : <>Déjà inscrit ? <Link className="underline" href="/login">Connecte-toi</Link></>}
      </p>
    </main>
  );
}
