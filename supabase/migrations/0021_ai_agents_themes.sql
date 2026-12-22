-- QuizzBook — migration 0021 : apparence des quiz publiés par un agent.
-- theme_mode 'fixed' = un seul thème ; 'auto' = l'agent choisit à chaque publication.
-- bg_image_path (bucket quiz-backgrounds, dossier de l'agent) remplace les thèmes quand elle est renseignée.
-- Ajouts uniquement : aucune donnée existante n'est modifiée.
alter table public.ai_agents
  add column if not exists theme_mode text not null default 'auto' check (theme_mode in ('fixed', 'auto')),
  add column if not exists theme text not null default 'default'
    check (theme in ('default','ocean','nature','energie','nuit','royal','passion','minimal','espace','afrique','tech')),
  add column if not exists bg_image_path text
    check (bg_image_path is null or (starts_with(bg_image_path, user_id::text || '/') and position('..' in bg_image_path) = 0));

-- agent_apply : enregistre les deux nouveaux réglages (même technique que la migration 0020).
do $mig$
declare def text := pg_get_functiondef('public.agent_apply(uuid,jsonb)'::regprocedure);
  marker text := '  update public.ai_agents set';
  cols text := 'pauses = a.pauses, ';
begin
  if position('theme_mode' in def) > 0 then return; end if;
  if position(marker in def) = 0 or position(cols in def) = 0 then raise exception 'agent_apply : point d''insertion introuvable'; end if;
  def := replace(def, marker, $g$  if p ? 'theme_mode' then a.theme_mode := p->>'theme_mode'; end if;
  if p ? 'theme' then a.theme := p->>'theme'; end if;

$g$ || marker);
  execute replace(def, cols, cols || 'theme_mode = a.theme_mode, theme = a.theme, ');
end $mig$;

-- agent_publish : le serveur décide de l'apparence (image de l'agent > thème unique > thème proposé par l'agent).
do $mig$
declare def text := pg_get_functiondef('public.agent_publish(uuid,jsonb)'::regprocedure);
  cols text := 'difficulty, timed)';
  vals text := 'diff::public.quiz_difficulty, false)';
  themes text := $t$array['ocean','nature','energie','nuit','royal','passion','minimal','espace','afrique','tech']$t$;
begin
  if position('bg_image_path' in def) > 0 then return; end if;
  if position(cols in def) = 0 or position(vals in def) = 0 then raise exception 'agent_publish : point d''insertion introuvable'; end if;
  def := replace(def, cols, 'difficulty, timed, theme, bg_image_path)');
  execute replace(def, vals, 'diff::public.quiz_difficulty, false,
    case when a.bg_image_path is not null then ''default''
         when a.theme_mode = ''fixed'' then a.theme
         when (p->>''theme'') = any (' || themes || ') then p->>''theme''
         else (' || themes || ')[1 + floor(random() * 10)::int] end,
    a.bg_image_path)');
end $mig$;

-- Image de fond d'un agent : seul un administrateur peut l'envoyer, et uniquement dans le dossier d'un agent.
-- Pas de droit de suppression : les quiz déjà publiés continuent d'utiliser leur image.
drop policy if exists qbg_admin_agent_insert on storage.objects;
create policy qbg_admin_agent_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quiz-backgrounds' and public.is_admin()
    and exists (select 1 from public.ai_agents a where a.user_id::text = (storage.foldername(name))[1]));

create or replace function public.admin_agent_set_background(p_agent uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  perform public.assert_admin();
  select user_id into uid from public.ai_agents where id = p_agent;
  if uid is null then raise exception 'agent introuvable'; end if;
  if p_path is not null and (p_path !~ ('^' || uid::text || '/[A-Za-z0-9_-]+\.(jpg|png|webp)$')
      or not exists (select 1 from storage.objects where bucket_id = 'quiz-backgrounds' and name = p_path))
  then raise exception 'image de fond invalide'; end if;
  update public.ai_agents set bg_image_path = p_path, updated_at = now() where id = p_agent;
end $$;
revoke all on function public.admin_agent_set_background(uuid, text) from public, anon;
grant execute on function public.admin_agent_set_background(uuid, text) to authenticated;
