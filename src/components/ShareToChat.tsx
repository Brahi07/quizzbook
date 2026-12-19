"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Send, Users, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { Avatar, Loading } from "@/components/ui";
import type { ConversationItem } from "@/lib/chat";
import { convName } from "@/lib/chat";
import { play } from "@/lib/sounds";

/** Envoie un quiz ou un défi dans une conversation sous forme de carte interactive. */
export default function ShareToChat({ kind, id, title, onClose }: { kind: "quiz" | "challenge"; id: string; title: string; onClose: () => void }) {
  const [list, setList] = useState<ConversationItem[] | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.rpc("list_conversations").then(({ data, error }) => { if (error) setErr(error.message); setList((data as ConversationItem[]) ?? []); });
  }, []);

  async function send(c: ConversationItem) {
    setBusy(c.id); setErr("");
    const { error } = await supabase.rpc("send_message", {
      p_conv: c.id, p_kind: kind, p_body: null, p_media_path: null, p_duration_ms: null,
      p_quiz: kind === "quiz" ? id : null, p_challenge: kind === "challenge" ? id : null,
    });
    setBusy(null);
    if (error) setErr(error.message); else { play("message_out"); setSent((s) => new Set(s).add(c.id)); }
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/55 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Envoyer dans un chat" className="pop flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-2xl p-4 sm:rounded-2xl"
        style={{ background: "var(--bg)", border: "1px solid var(--line)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">Envoyer « {title} »</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>
        {err && <p className="mt-2 text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          {list === null ? <Loading /> : list.length === 0 ? (
            <div className="py-6 text-center text-sm" style={{ color: "var(--mute)" }}>
              Tu n&apos;as pas encore de conversation.
              <div className="mt-3"><Link href="/messages/new" className="btn btn-brand">Démarrer une discussion</Link></div>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {list.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-xl p-2">
                  {c.kind === "group" ? <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}><Users size={20} /></span> : <Avatar name={convName(c)} url={c.other?.avatar_url} size={40} />}
                  <span className="min-w-0 flex-1 truncate font-semibold">{convName(c)}</span>
                  <button className="btn btn-ghost !min-h-9 !px-3 text-sm" disabled={busy === c.id || sent.has(c.id)} onClick={() => send(c)}>
                    {sent.has(c.id) ? <><Check size={16} />Envoyé</> : <><Send size={16} />Envoyer</>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
