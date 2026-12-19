"use client";
import { useEffect, useState } from "react";
import { Ban, ImageIcon, LogOut, Pencil, ShieldCheck, UserMinus, UserPlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { Member } from "@/lib/chat";
import UserSearch, { type FoundUser } from "@/components/UserSearch";
import { confirmDialog, promptDialog } from "@/components/ui/Dialog";
import { Avatar } from "@/components/ui";

/** Fenêtre d'infos : membres et rôles d'un groupe, ou blocage d'une personne en discussion privée. */
export default function ConvInfo({ convId, kind, title, members, me, onClose, onChanged, onLeft, onBackground }: {
  convId: string; kind: "direct" | "group"; title: string | null; members: Member[]; me: string;
  onClose: () => void; onChanged: () => void; onLeft: () => void; onBackground: () => void;
}) {
  const other = members.find((m) => m.user_id !== me);
  const isAdmin = members.find((m) => m.user_id === me)?.role === "admin";
  const [blocked, setBlocked] = useState(false);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<FoundUser[]>([]);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind !== "direct" || !other) return;
    supabase.from("blocks").select("blocked_id").eq("blocker_id", me).eq("blocked_id", other.user_id).maybeSingle().then(({ data }) => setBlocked(!!data));
  }, [kind, other, me]);

  async function run(p: PromiseLike<{ error: { message: string } | null }>, after?: () => void) {
    setBusy(true); setErr("");
    const { error } = await p; setBusy(false);
    if (error) return setErr(error.message);
    after?.(); onChanged();
  }

  async function toggleBlock() {
    if (!other) return;
    if (!blocked && !(await confirmDialog({ title: `Bloquer ${other.profiles?.username ?? "cette personne"} ?`, message: "Vous ne pourrez plus vous écrire.", ok: "Bloquer", danger: true }))) return;
    await run(blocked ? supabase.from("blocks").delete().match({ blocker_id: me, blocked_id: other.user_id }) : supabase.from("blocks").insert({ blocker_id: me, blocked_id: other.user_id }), () => setBlocked(!blocked));
  }
  async function leave() {
    if (!(await confirmDialog({ title: "Quitter le groupe ?", ok: "Quitter", danger: true }))) return;
    setBusy(true); const { error } = await supabase.rpc("leave_conversation", { p_conv: convId }); setBusy(false);
    if (error) return setErr(error.message);
    onLeft();
  }
  async function rename() {
    const v = await promptDialog({ title: "Nom du groupe", ok: "Enregistrer", input: { type: "text", placeholder: title ?? "Nom du groupe", minLength: 1 } });
    if (v) await run(supabase.rpc("rename_group", { p_conv: convId, p_title: v }));
  }
  async function addPicked() {
    if (!picked.length) return;
    await run(supabase.rpc("add_group_members", { p_conv: convId, p_users: picked.map((p) => p.id) }), () => { setPicked([]); setAdding(false); });
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/55 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="pop flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-2xl p-4 sm:rounded-2xl" style={{ background: "var(--bg)", border: "1px solid var(--line)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{kind === "group" ? title ?? "Groupe" : other?.profiles?.username ?? "Discussion"}</h2>
          {kind === "group" && isAdmin && <button className="icon-btn" onClick={rename} aria-label="Renommer"><Pencil size={19} /></button>}
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>
        {err && <p className="mt-2 text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          <button className="btn btn-ghost mb-3 w-full" onClick={onBackground}><ImageIcon size={18} />Arrière-plan de la discussion</button>
          {kind === "group" ? (
            <>
              <p className="mb-1 text-xs font-semibold" style={{ color: "var(--mute)" }}>{members.length} membre{members.length > 1 ? "s" : ""}</p>
              <ul className="flex flex-col gap-1">
                {members.map((m) => (
                  <li key={m.user_id} className="flex items-center gap-3 rounded-xl p-1.5">
                    <Avatar name={m.profiles?.username ?? "?"} url={m.profiles?.avatar_url} size={38} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{m.profiles?.username ?? "?"}{m.user_id === me && " (toi)"}</span>
                    {m.role === "admin" && <span className="chip chip-brand gap-1"><ShieldCheck size={12} />Admin</span>}
                    {isAdmin && m.user_id !== me && (
                      <>
                        <button className="icon-btn !h-8 !w-8" disabled={busy} aria-label={m.role === "admin" ? "Retirer admin" : "Nommer admin"} onClick={() => run(supabase.rpc("set_member_role", { p_conv: convId, p_user: m.user_id, p_role: m.role === "admin" ? "member" : "admin" }))}><ShieldCheck size={17} /></button>
                        <button className="icon-btn !h-8 !w-8" style={{ color: "var(--bad)" }} disabled={busy} aria-label="Retirer du groupe" onClick={() => run(supabase.rpc("remove_group_member", { p_conv: convId, p_user: m.user_id }))}><UserMinus size={17} /></button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {isAdmin && (
                <div className="mt-3">
                  <button className="btn btn-ghost w-full" onClick={() => setAdding((v) => !v)}><UserPlus size={18} />Ajouter des membres</button>
                  {adding && (
                    <div className="card mt-2 flex flex-col gap-2">
                      <UserSearch onPick={(u) => { if (!members.some((m) => m.user_id === u.id) && !picked.some((p) => p.id === u.id)) setPicked([...picked, u]); }} />
                      {picked.length > 0 && <div className="flex flex-wrap gap-1.5">{picked.map((p) => <span key={p.id} className="chip chip-brand gap-1">{p.username}<button onClick={() => setPicked(picked.filter((x) => x.id !== p.id))} aria-label={`Retirer ${p.username}`}><X size={12} /></button></span>)}</div>}
                      <button className="btn btn-brand" disabled={busy || !picked.length} onClick={addPicked}>Ajouter</button>
                    </div>
                  )}
                </div>
              )}
              <button className="btn btn-danger mt-4 w-full" disabled={busy} onClick={leave}><LogOut size={18} />Quitter le groupe</button>
            </>
          ) : (
            <button className={`btn w-full ${blocked ? "btn-ghost" : "btn-danger"}`} disabled={busy} onClick={toggleBlock}><Ban size={18} />{blocked ? "Débloquer" : "Bloquer cette personne"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
