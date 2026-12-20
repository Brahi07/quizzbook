"use client";
import { useEffect, useState } from "react";
import { Ban, Camera, Copy, ImageIcon, Link2, LogOut, Pencil, RefreshCw, Share2, ShieldCheck, Trash2, UserMinus, UserPlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { Member } from "@/lib/chat";
import UserSearch, { type FoundUser } from "@/components/UserSearch";
import { confirmDialog, promptDialog } from "@/components/ui/Dialog";
import { Avatar } from "@/components/ui";
import GroupAvatar from "@/components/chat/GroupAvatar";
import { inviteUrl } from "@/lib/groups";
import { compressImage } from "@/lib/image";
import { sniffBlob } from "@/lib/filecheck";

/** Fenêtre d'infos : membres et rôles d'un groupe, ou blocage d'une personne en discussion privée. */
export default function ConvInfo({ convId, kind, title, avatarPath, onlyAdminsAdd, members, me, onClose, onChanged, onLeft, onBackground }: {
  convId: string; kind: "direct" | "group"; title: string | null; avatarPath?: string | null; onlyAdminsAdd?: boolean; members: Member[]; me: string;
  onClose: () => void; onChanged: () => void; onLeft: () => void; onBackground: () => void;
}) {
  const other = members.find((m) => m.user_id !== me);
  const isAdmin = members.find((m) => m.user_id === me)?.role === "admin";
  const [blocked, setBlocked] = useState(false);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<FoundUser[]>([]);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // Les admins ajoutent toujours ; les autres membres seulement si l'option « seuls les admins » est désactivée.
  const canAdd = isAdmin || onlyAdminsAdd === false;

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
  async function setOnlyAdmins(v: boolean) { await run(supabase.rpc("set_group_only_admins_add", { p_conv: convId, p_value: v })); }

  async function changePhoto(file: File | null) {
    if (!file || busy) return;
    setBusy(true); setErr("");
    try {
      if (!file.type.startsWith("image/") || file.type === "image/gif") throw new Error("Choisis une photo JPEG, PNG ou WebP.");
      const blob = await compressImage(file, 512, 0.85);
      const real = await sniffBlob(blob, "image");
      if (!real || real === "image/gif") throw new Error("Ce fichier n'est pas une vraie photo.");
      if (blob.size > 2 * 1024 * 1024) throw new Error("Photo trop lourde (2 Mo maximum).");
      const ext = real === "image/jpeg" ? "jpg" : real === "image/png" ? "png" : "webp";
      const path = `${convId}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("group-avatars").upload(path, blob, { contentType: real, upsert: false, cacheControl: "31536000" });
      if (up.error) throw new Error(`Envoi impossible : ${up.error.message}`);
      const { error } = await supabase.rpc("set_group_photo", { p_conv: convId, p_path: path });
      if (error) { await supabase.storage.from("group-avatars").remove([path]); throw new Error(error.message); }
      if (avatarPath) await supabase.storage.from("group-avatars").remove([avatarPath]);
      onChanged();
    } catch (e) { setErr(e instanceof Error ? e.message : "Échec de l'envoi."); }
    setBusy(false);
  }
  async function removePhoto() {
    if (!avatarPath || busy) return;
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("set_group_photo", { p_conv: convId, p_path: null });
    if (error) setErr(error.message); else { await supabase.storage.from("group-avatars").remove([avatarPath]); onChanged(); }
    setBusy(false);
  }

  async function getLink(reset = false): Promise<string | null> {
    setErr(""); setNote("");
    const { data, error } = await supabase.rpc(reset ? "reset_group_invite" : "get_group_invite", { p_conv: convId });
    if (error || !data) { setErr(error?.message ?? "Lien indisponible"); return null; }
    return inviteUrl(data as string);
  }
  async function copyLink() {
    const url = await getLink(); if (!url) return;
    try { await navigator.clipboard.writeText(url); setNote("Lien copié."); } catch { await promptDialog({ title: "Lien du groupe", ok: "OK", input: { type: "text", placeholder: url, minLength: 0 } }); }
  }
  async function shareLink() {
    const url = await getLink(); if (!url) return;
    const text = `Rejoins le groupe « ${title ?? "Groupe"} » sur QuizzBook`;
    if (navigator.share) { try { await navigator.share({ title: title ?? "Groupe", text, url }); } catch { /* partage annulé */ } }
    else { try { await navigator.clipboard.writeText(url); setNote("Lien copié."); } catch { setErr("Partage impossible sur cet appareil."); } }
  }
  async function resetLink() {
    if (!(await confirmDialog({ title: "Réinitialiser le lien ?", message: "L'ancien lien ne fonctionnera plus. Les membres actuels restent dans le groupe.", ok: "Réinitialiser", danger: true }))) return;
    const url = await getLink(true); if (url) setNote("Nouveau lien créé. Copie-le ou partage-le.");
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
        {kind === "group" && (
          <div className="mt-3 flex flex-col items-center">
            <div className="relative">
              <GroupAvatar path={avatarPath} size={84} />
              {isAdmin && (
                <label className="absolute -bottom-1 -right-1 grid h-9 w-9 cursor-pointer place-items-center rounded-full shadow" style={{ background: "var(--brand)", color: "var(--on-brand)", opacity: busy ? 0.6 : 1 }} aria-label="Changer la photo du groupe">
                  <Camera size={18} />
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy} onChange={(e) => { changePhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                </label>
              )}
            </div>
            {isAdmin && avatarPath && <button className="mt-2 flex items-center gap-1 text-xs underline" style={{ color: "var(--mute)" }} onClick={removePhoto} disabled={busy}><Trash2 size={13} />Retirer la photo</button>}
          </div>
        )}
        {err && <p className="mt-2 text-sm font-semibold" style={{ color: "var(--bad)" }}>{err}</p>}
        {note && <p role="status" className="mt-2 text-sm font-semibold" style={{ color: "var(--ok)" }}>{note}</p>}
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
              {canAdd && (
                <div className="card mt-3 flex flex-col gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-bold"><Link2 size={16} />Lien d&apos;invitation</p>
                  <p className="text-xs" style={{ color: "var(--mute)" }}>Toute personne qui ouvre ce lien peut demander à rejoindre le groupe.</p>
                  <div className="flex gap-2">
                    <button className="btn btn-ghost flex-1" disabled={busy} onClick={copyLink}><Copy size={17} />Copier</button>
                    <button className="btn btn-brand flex-1" disabled={busy} onClick={shareLink}><Share2 size={17} />Partager</button>
                  </div>
                  {isAdmin && <button className="flex items-center justify-center gap-1.5 text-xs underline" style={{ color: "var(--mute)" }} disabled={busy} onClick={resetLink}><RefreshCw size={13} />Réinitialiser le lien</button>}
                </div>
              )}
              {isAdmin && (
                <label className="card mt-3 flex cursor-pointer items-center gap-3">
                  <span className="min-w-0 flex-1"><b className="block text-sm">Seuls les admins peuvent ajouter des membres</b><span className="text-xs" style={{ color: "var(--mute)" }}>{onlyAdminsAdd === false ? "Désactivé : tous les membres peuvent ajouter du monde et partager le lien." : "Activé : seuls les admins ajoutent du monde et partagent le lien."}</span></span>
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={onlyAdminsAdd !== false} disabled={busy} onChange={(e) => setOnlyAdmins(e.target.checked)} />
                </label>
              )}
              {canAdd && (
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
