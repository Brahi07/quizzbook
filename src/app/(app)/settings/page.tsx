"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, KeyRound, LogOut, Search, Volume2, CircleDashed, Trash2, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { isMuted, setMuted } from "@/lib/sounds";
import { getThemePref, saveTheme, type ThemePref } from "@/lib/theme";
import { confirmDialog, promptDialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui";
import { accountAction } from "@/lib/account";
import InstallButton from "@/components/InstallButton";

const THEMES: { id: ThemePref; label: string }[] = [{ id: "light", label: "Clair" }, { id: "dark", label: "Sombre" }, { id: "auto", label: "Auto" }];
const ROW = "flex min-h-12 w-full items-center gap-3 text-left text-[15px]";

export default function Settings() {
  const router = useRouter();
  const [theme, setTheme] = useState<ThemePref>("auto");
  const [sound, setSound] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setTheme(getThemePref()); setSound(!isMuted());
    supabase.rpc("is_admin").then(({ data }) => setIsAdmin(!!data));
  }, []);

  async function pickTheme(t: ThemePref) {
    setTheme(t); setMsg("");
    if (!(await saveTheme(t))) setMsg("Thème appliqué sur cet appareil, mais pas enregistré sur ton compte.");
  }
  async function changePassword() {
    if (!(await reauth())) return;
    const pw = await promptDialog({ title: "Nouveau mot de passe", message: "6 caractères minimum.", ok: "Modifier", input: { type: "password", placeholder: "Mot de passe", minLength: 6 } });
    if (!pw) return;
    const { error } = await supabase.auth.updateUser({ password: pw });
    setMsg(error ? error.message : "Mot de passe modifié.");
  }
  /** Ré-vérifie le mot de passe actuel avant une opération sensible. */
  async function reauth(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) { setMsg("Reconnecte-toi puis réessaie."); return false; }
    const cur = await promptDialog({ title: "Confirme ton mot de passe actuel", ok: "Continuer", input: { type: "password", placeholder: "Mot de passe actuel", minLength: 6 } });
    if (!cur) return false;
    const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: cur });
    if (error) { setMsg("Mot de passe actuel incorrect."); return false; }
    return true;
  }
  async function deleteAccount() {
    if (!(await confirmDialog({ title: "Supprimer ton compte ?", message: "Tes quiz, statuts, messages, photos, vocaux et données seront supprimés définitivement.", ok: "Continuer", danger: true }))) return;
    if (!(await reauth())) return;
    setMsg("Suppression en cours…");
    const err = await accountAction({ action: "delete_me" });
    if (err) return setMsg(err);
    await supabase.auth.signOut({ scope: "local" }); router.replace("/signup"); router.refresh();
  }
  async function logout() {
    if (!(await confirmDialog({ title: "Se déconnecter ?", ok: "Se déconnecter", danger: true }))) return;
    await supabase.auth.signOut(); router.replace("/login"); router.refresh();
  }

  const chevron = <ChevronRight size={18} style={{ color: "var(--mute)" }} />;
  return (
    <>
      <PageHeader title="Paramètres" back><InstallButton /></PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <h2 className="mb-2 text-sm font-semibold" style={{ color: "var(--mute)" }}>Apparence</h2>
        <div className="seg" role="group" aria-label="Thème">
          {THEMES.map((t) => <button key={t.id} aria-pressed={theme === t.id} onClick={() => pickTheme(t.id)}>{t.label}</button>)}
        </div>
        <p className="mt-1 text-xs" style={{ color: "var(--mute)" }}>« Auto » suit le réglage de ton téléphone.</p>

        <div className="mt-5 flex flex-col divide-y" style={{ borderColor: "var(--line)" }}>
          <label className={ROW}><Volume2 size={20} /><span className="flex-1">Sons</span>
            <input type="checkbox" className="h-5 w-5 accent-[#08C9D2]" checked={sound} onChange={(e) => { setSound(e.target.checked); setMuted(!e.target.checked); }} /></label>
          <Link href="/u" className={ROW} style={{ borderColor: "var(--line)" }}><Search size={20} /><span className="flex-1">Trouver des joueurs</span>{chevron}</Link>
          <Link href="/status/new" className={ROW} style={{ borderColor: "var(--line)" }}><CircleDashed size={20} /><span className="flex-1">Publier un statut</span>{chevron}</Link>
          <button className={ROW} style={{ borderColor: "var(--line)" }} onClick={changePassword}><KeyRound size={20} /><span className="flex-1">Changer le mot de passe</span>{chevron}</button>
          <Link href="/privacy" className={ROW} style={{ borderColor: "var(--line)" }}><ShieldCheck size={20} /><span className="flex-1">Confidentialité et autorisations</span>{chevron}</Link>
          {isAdmin && <Link href="/admin" className={ROW} style={{ borderColor: "var(--line)" }}><Volume2 size={20} /><span className="flex-1">Espace admin</span>{chevron}</Link>}
        </div>
        {msg && <p role="status" className="mt-3 text-sm" style={{ color: "var(--accent)" }}>{msg}</p>}
        <button className="btn btn-ghost mt-8 w-full" onClick={deleteAccount}><Trash2 size={18} />Supprimer mon compte</button>
        <button className="btn btn-danger mt-3 w-full" onClick={logout}><LogOut size={18} />Se déconnecter</button>
      </div>
    </>
  );
}
