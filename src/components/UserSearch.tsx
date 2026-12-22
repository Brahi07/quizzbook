"use client";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui";

export type FoundUser = { id: string; username: string; qb_id: string; avatar_url?: string | null; is_agent?: boolean };

export default function UserSearch({ onPick, placeholder = "Pseudo ou identifiant QB-…" }: { onPick: (u: FoundUser) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = q.trim().replace(/[%,()*\\]/g, "");
    if (term.length < 2) { setRes([]); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      const { data } = await supabase.from("profiles").select("id,username,qb_id,avatar_url,is_agent")
        .or(`username.ilike.%${term}%,qb_id.ilike.%${term}%`).limit(10).returns<FoundUser[]>();
      setRes(data ?? []); setBusy(false);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div>
      <div className="relative">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--mute)" }} />
        <input className="field !pl-10" aria-label="Rechercher un joueur" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {q.trim().length >= 2 && (
        <ul className="mt-2 flex flex-col gap-1">
          {res.map((u) => (
            <li key={u.id}><button type="button" onClick={() => onPick(u)} className="card flex w-full items-center gap-3 !p-2 text-left">
              <Avatar name={u.username} url={u.avatar_url} />
              <span><b className="block leading-tight">{u.username}</b><span className="text-xs" style={{ color: "var(--accent)" }}>{u.qb_id}{u.is_agent ? " · Agent IA" : ""}</span></span>
            </button></li>
          ))}
          {!res.length && !busy && <li className="p-2 text-sm" style={{ color: "var(--mute)" }}>Aucun joueur trouvé.</li>}
        </ul>
      )}
    </div>
  );
}
