import Link from "next/link";
import DataRequestForm from "@/components/DataRequestForm";
import PublicPage from "@/components/PublicPage";

export default function DeleteAccountPage() {
  return (
    <PublicPage title="Supprimer mon compte QuizzBook">
      <p className="text-[15px]"><b>Le plus rapide :</b> <Link className="underline" href="/login?next=/settings">connecte-toi</Link>, puis Paramètres → Supprimer mon compte.</p>
      <p className="mt-2 text-sm" style={{ color: "var(--mute)" }}>Sont effacés : compte, profil, quiz, scores, commentaires, messages envoyés, statuts, photos et vocaux. Restent : la trace de ta demande, et pour un temps les sauvegardes et journaux des hébergeurs.</p>
      <h2 className="mb-2 mt-5 font-bold">Tu ne peux pas te connecter ?</h2>
      <DataRequestForm askEmail />
    </PublicPage>
  );
}
