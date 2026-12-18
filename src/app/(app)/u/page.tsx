"use client";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import UserSearch from "@/components/UserSearch";

export default function Find() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Trouver des joueurs" back />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <UserSearch onPick={(u) => router.push(`/u/${u.id}`)} />
      </div>
    </>
  );
}
