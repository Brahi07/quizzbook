-- La clé IA est stockée dans Supabase Vault (secret nommé « ai_api_key », créé hors dépôt).
-- Seule la clé de service (Edge Function) peut la lire ; le secret d'environnement AI_API_KEY, s'il existe, est prioritaire.
create or replace function public.get_ai_key() returns text
language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'ai_api_key' limit 1
$$;
revoke all on function public.get_ai_key() from public, anon, authenticated;
grant execute on function public.get_ai_key() to service_role;
