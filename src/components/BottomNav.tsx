"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Swords, PlusCircle, MessageCircle, User } from "lucide-react";

const items = [
  { href: "/", label: "Accueil", Icon: Home },
  { href: "/defis", label: "Défis", Icon: Swords },
  { href: "/create", label: "Créer", Icon: PlusCircle },
  { href: "/messages", label: "Messages", Icon: MessageCircle },
  { href: "/profile", label: "Profil", Icon: User },
];

export default function BottomNav() {
  const path = usePathname();
  return (
    <nav className="flex border-t pb-[env(safe-area-inset-bottom)]" style={{ background: "var(--card)", borderColor: "var(--line)" }}>
      {items.map(({ href, label, Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]" style={{ color: active ? "var(--brand)" : "var(--mute)" }}>
            <Icon size={24} strokeWidth={active ? 2.6 : 2} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
