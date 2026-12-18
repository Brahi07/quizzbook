"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Trophy, PlusSquare, MessageCircle, User } from "lucide-react";
import { useLive } from "@/lib/live";

const items = [
  { href: "/", label: "Accueil", Icon: Home },
  { href: "/defis", label: "Défis", Icon: Trophy },
  { href: "/create", label: "Créer", Icon: PlusSquare },
  { href: "/messages", label: "Messages", Icon: MessageCircle },
  { href: "/profile", label: "Profil", Icon: User },
];

export default function BottomNav() {
  const path = usePathname();
  const { unread } = useLive();
  return (
    <nav className="flex shrink-0 border-t pb-[env(safe-area-inset-bottom)]" style={{ background: "var(--bg)", borderColor: "var(--line)" }}>
      {items.map(({ href, label, Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href) || (href === "/profile" && path.startsWith("/settings"));
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium" style={{ color: active ? "var(--brand-ink)" : "var(--mute)" }}>
            <span className="relative">
              <Icon size={22} strokeWidth={active ? 2.5 : 2} />
              {href === "/messages" && unread > 0 && <span className="absolute -right-2.5 -top-1.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold leading-4" style={{ background: "var(--bad)", color: "var(--bg)" }}>{unread > 99 ? "99+" : unread}</span>}
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
