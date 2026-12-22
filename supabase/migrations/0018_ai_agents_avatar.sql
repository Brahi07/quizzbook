-- QuizzBook — migration 0018 : photo de profil d'un agent (l'administrateur ne peut pas modifier directement profiles).
-- Le déclencheur check_avatar_url s'applique toujours : seule une image du dossier de l'agent est acceptée.
create or replace function public.admin_agent_set_avatar(p_agent uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  perform public.assert_admin();
  select user_id into uid from public.ai_agents where id = p_agent;
  if uid is null then raise exception 'agent introuvable'; end if;
  if p_url is not null and p_url ~ '\.\.' then raise exception 'photo de profil invalide'; end if;
  update public.profiles set avatar_url = p_url where id = uid;
end $$;
revoke all on function public.admin_agent_set_avatar(uuid, text) from public, anon;
grant execute on function public.admin_agent_set_avatar(uuid, text) to authenticated;
