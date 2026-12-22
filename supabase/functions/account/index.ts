// Edge Function « account » : suppression complète d'un compte (fichiers puis compte) et suspension par un administrateur.
import { createClient } from "jsr:@supabase/supabase-js@2";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const isAdmin = async (id: string) => !!(await admin.from("admins").select("user_id").eq("user_id", id).maybeSingle()).data;

async function erase(uid: string, byAdmin: boolean): Promise<string | null> {
  const { data, error } = await admin.rpc("user_files", { p_user: uid });
  if (error) return "Impossible de lister les fichiers.";
  const byBucket = new Map<string, string[]>();
  for (const f of (data ?? []) as { bucket: string; path: string }[]) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const r = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (r.error) return "La suppression des fichiers a échoué. Réessaie.";
    }
  }
  // Les demandes liées au compte sont conservées (preuve du traitement) mais détachées par la base.
  const del = await admin.auth.admin.deleteUser(uid);
  if (del.error) return "La suppression du compte a échoué. Réessaie.";
  await admin.from("account_deletions").insert({ files: (data ?? []).length, by_admin: byAdmin });
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: "Connecte-toi." }, 401);
  let body: { action?: string; user_id?: string; email?: string; password?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  if (body.action === "delete_me") {
    if (await isAdmin(user.id)) return json({ error: "Un compte administrateur ne peut pas être supprimé ici." }, 403);
    // Une connexion récente est exigée (le formulaire redemande le mot de passe juste avant).
    if (!user.last_sign_in_at || Date.now() - Date.parse(user.last_sign_in_at) > 10 * 60 * 1000) return json({ error: "Reconnecte-toi puis réessaie." }, 403);
    const err = await erase(user.id, false);
    return err ? json({ error: err }, 500) : json({ ok: true });
  }

  if (!(await isAdmin(user.id))) return json({ error: "Réservé aux administrateurs." }, 403);
  const target = String(body.user_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ error: "Compte invalide." }, 400);
  if (await isAdmin(target)) return json({ error: "Impossible sur un administrateur." }, 403);
  const log = (action: string) => admin.from("admin_audit_log").insert({ actor: user.id, action, target });
  if (body.action === "admin_delete") {
    const err = await erase(target, true);
    if (err) return json({ error: err }, 500);
    await log("compte supprimé sur demande");
    return json({ ok: true });
  }
  if (body.action === "suspend" || body.action === "unsuspend") {
    const on = body.action === "suspend";
    const r = await admin.auth.admin.updateUserById(target, { ban_duration: on ? "87600h" : "none" });
    if (r.error) return json({ error: "Action impossible." }, 500);
    await log(on ? "compte suspendu" : "compte réactivé");
    return json({ ok: true });
  }
  return json({ error: "Action inconnue" }, 400);
});
