"use client";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import UserSearch from "@/components/UserSearch";

export default function Find() {
  const router = useRouter();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5">
      <div className="mb-4 flex items-center gap-3"><button onClick={() => router.back()} aria-label="Retour"><ArrowLeft /></button><h1 className="text-2xl font-black">Trouver des joueurs</h1></div>
      <UserSearch onPick={(u) => router.push(`/u/${u.id}`)} />
    </div>
  );
}
