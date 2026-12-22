"use client";
import { usePathname } from "next/navigation";
import BottomNav from "@/components/BottomNav";
import LiveBoot from "@/components/LiveBoot";
import GuestGate from "@/components/GuestGate";
import ConsentGate from "@/components/ConsentGate";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth-state";

// Un visiteur (sans compte) peut parcourir le fil et jouer à un quiz ; le reste demande un compte.
const guestOk = (path: string) => path === "/" || path.startsWith("/quiz/");

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { ready, loggedIn } = useAuth();
  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col">
      <div className="flex min-h-0 flex-1 flex-col">
        {!ready ? <Loading /> : loggedIn ? <ConsentGate>{children}</ConsentGate> : guestOk(path) ? children : <GuestGate path={path} />}
      </div>
      <BottomNav />
      <LiveBoot />
    </div>
  );
}
