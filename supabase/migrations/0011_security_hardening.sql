-- 0011 : durcissement sécurité (aucune donnée supprimée)

-- 1. Droits SQL : anon n'a aucun accès aux tables/séquences publiques
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- authenticated : jamais TRUNCATE/REFERENCES/TRIGGER
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- authenticated : retirer INSERT/UPDATE/DELETE quand aucune politique RLS ne les autorise
do $$
declare t record; c text;
begin
  for t in select tablename from pg_tables where schemaname='public' loop
    foreach c in array array['INSERT','UPDATE','DELETE'] loop
      if not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.tablename and p.cmd in (c,'ALL')) then
        execute format('revoke %s on public.%I from authenticated', c, t.tablename);
      end if;
    end loop;
  end loop;
end $$;

-- 2. quizzes : colonnes insérables limitées (pas de compteurs / dates forgés)
revoke insert on public.quizzes from authenticated;
grant insert (id, creator_id, title, description, category, difficulty, timed, bg_image_path) on public.quizzes to authenticated;

-- 3. likes / commentaires : uniquement sur quiz publié ou à soi
drop policy if exists likes_insert on public.likes;
create policy likes_insert on public.likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.quizzes z where z.id = quiz_id and (z.status = 'published' or z.creator_id = auth.uid())));
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.quizzes z where z.id = quiz_id and (z.status = 'published' or z.creator_id = auth.uid())));

-- 4. Anti-abus côté serveur
create or replace function public.limit_inserts() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int := tg_argv[1]::int; win interval := tg_argv[2]::interval; col text := tg_argv[0]; tcol text := coalesce(tg_argv[3],'created_at');
begin
  execute format('select count(*) from %I.%I where %I = $1 and %I > now() - $2', tg_table_schema, tg_table_name, col, tcol)
    into n using (to_jsonb(new)->>col)::uuid, win;
  if n >= lim then raise exception 'trop d''actions, réessaie plus tard'; end if;
  return new;
end $$;
revoke all on function public.limit_inserts() from public, anon, authenticated;

drop trigger if exists lim_quizzes on public.quizzes;
create trigger lim_quizzes before insert on public.quizzes for each row execute function public.limit_inserts('creator_id','30','1 day');
drop trigger if exists lim_comments on public.comments;
create trigger lim_comments before insert on public.comments for each row execute function public.limit_inserts('user_id','10','1 minute');
drop trigger if exists lim_likes on public.likes;
create trigger lim_likes before insert on public.likes for each row execute function public.limit_inserts('user_id','60','1 minute');
drop trigger if exists lim_follows on public.follows;
create trigger lim_follows before insert on public.follows for each row execute function public.limit_inserts('follower_id','60','1 minute');
drop trigger if exists lim_conversations on public.conversations;
create trigger lim_conversations before insert on public.conversations for each row execute function public.limit_inserts('created_by','30','1 hour');

create or replace function public.limit_quiz_structure() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'quiz_questions' then
    if (select count(*) from quiz_questions where quiz_id = new.quiz_id) >= 30 then raise exception 'maximum 30 questions par quiz'; end if;
  else
    if (select count(*) from quiz_answers where question_id = new.question_id) >= 8 then raise exception 'maximum 8 réponses par question'; end if;
  end if;
  return new;
end $$;
revoke all on function public.limit_quiz_structure() from public, anon, authenticated;
drop trigger if exists lim_questions on public.quiz_questions;
create trigger lim_questions before insert on public.quiz_questions for each row execute function public.limit_quiz_structure();
drop trigger if exists lim_answers on public.quiz_answers;
create trigger lim_answers before insert on public.quiz_answers for each row execute function public.limit_quiz_structure();

-- 5. Fonctions internes non appelables directement
revoke execute on function public.is_blocked_between(uuid, uuid) from public, authenticated;
revoke execute on function public.is_conv_admin(uuid) from public, authenticated;
revoke execute on function public.sync_participant_count() from public, authenticated;

-- 6. Messages vocaux : suppression de ses propres fichiers
drop policy if exists voice_delete_own on storage.objects;
create policy voice_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'voice' and owner = auth.uid());

-- 7. Temps réel : canal de présence privé, réservé aux connectés
drop policy if exists qb_presence_read on realtime.messages;
create policy qb_presence_read on realtime.messages for select to authenticated using (realtime.topic() = 'qb-online');
drop policy if exists qb_presence_write on realtime.messages;
create policy qb_presence_write on realtime.messages for insert to authenticated with check (realtime.topic() = 'qb-online');

-- 8. Avatar : https uniquement
alter table public.profiles drop constraint if exists profiles_avatar_https;
alter table public.profiles add constraint profiles_avatar_https check (avatar_url is null or avatar_url ~* '^https://') not valid;

-- 9. Journal d'audit admin
create table if not exists public.admin_audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target text,
  detail jsonb
);
alter table public.admin_audit_log enable row level security;
drop policy if exists audit_read_admin on public.admin_audit_log;
create policy audit_read_admin on public.admin_audit_log for select to authenticated using (public.is_admin());
revoke all on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

create or replace function public.audit_sound_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into admin_audit_log(actor, action, target, detail)
  values (auth.uid(), tg_op || ' sound_settings', coalesce(new.event, old.event), jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)));
  return coalesce(new, old);
end $$;
revoke all on function public.audit_sound_settings() from public, anon, authenticated;
drop trigger if exists trg_audit_sound on public.sound_settings;
create trigger trg_audit_sound after insert or update or delete on public.sound_settings for each row execute function public.audit_sound_settings();

-- 10. Signalements
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('quiz','user','comment','status','message')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin());
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;

create or replace function public.report_content(p_type text, p_target uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if (select count(*) from reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'trop de signalements, réessaie plus tard';
  end if;
  insert into reports(reporter_id, target_type, target_id, reason) values (auth.uid(), p_type, p_target, trim(p_reason)) returning id into rid;
  return rid;
end $$;
revoke all on function public.report_content(text, uuid, text) from public, anon;
grant execute on function public.report_content(text, uuid, text) to authenticated;

-- 11. Blocage (si pas déjà exposé) et suppression de compte
create or replace function public.set_block(p_user uuid, p_block boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if p_user = auth.uid() then raise exception 'action impossible'; end if;
  if p_block then
    insert into blocks(blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  else
    delete from blocks where blocker_id = auth.uid() and blocked_id = p_user;
  end if;
end $$;
revoke all on function public.set_block(uuid, boolean) from public, anon;
grant execute on function public.set_block(uuid, boolean) to authenticated;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if exists (select 1 from admins where user_id = auth.uid()) then raise exception 'un compte admin ne peut pas être supprimé ici'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
