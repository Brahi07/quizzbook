-- Notifications : table protégée par RLS, générées uniquement par des déclencheurs serveur
-- (aucun client ne peut en fabriquer), regroupées à la lecture par RPC. Migration non destructive.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('like','comment','follow','reaction','share','play','challenge_invite','quiz_published','challenge_created')),
  actor_id uuid references public.profiles(id) on delete cascade,
  quiz_id uuid references public.quizzes(id) on delete cascade,
  challenge_id uuid references public.challenges(id) on delete cascade,
  status_id uuid references public.statuses(id) on delete cascade,
  group_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
-- Un même like / abonnement / réaction / invitation ne crée qu'une seule notification.
create unique index if not exists notifications_dedup_idx on public.notifications (user_id, group_key, actor_id)
  where type in ('like','follow','reaction','challenge_invite');

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
drop policy if exists notif_read on public.notifications;
drop policy if exists notif_update on public.notifications;
drop policy if exists notif_delete on public.notifications;
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Création interne (jamais appelable depuis l'API) : ignore soi-même et les blocages dans les deux sens.
create or replace function public.notify(p_user uuid, p_type text, p_actor uuid, p_quiz uuid, p_chal uuid, p_status uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k text := p_type || ':' || coalesce(p_quiz::text, p_chal::text, p_status::text, '');
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_actor is not null and exists (
    select 1 from blocks b where (b.blocker_id = p_user and b.blocked_id = p_actor) or (b.blocker_id = p_actor and b.blocked_id = p_user)
  ) then return; end if;
  insert into notifications (user_id, type, actor_id, quiz_id, challenge_id, status_id, group_key)
  select p_user, p_type, p_actor, p_quiz, p_chal, p_status, k
  where not (p_type in ('like','follow','reaction','challenge_invite') and exists (
    select 1 from notifications n where n.user_id = p_user and n.group_key = k and n.actor_id is not distinct from p_actor));
exception when others then null; -- une notification ne doit jamais faire échouer l'action d'origine
end $$;
revoke all on function public.notify(uuid, text, uuid, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.trg_notif_like() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify((select creator_id from quizzes where id = new.quiz_id), 'like', new.user_id, new.quiz_id, null, null);
  else
    delete from notifications where type = 'like' and actor_id = old.user_id and quiz_id = old.quiz_id;
  end if;
  return null;
end $$;
create or replace function public.trg_notif_comment() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify((select creator_id from quizzes where id = new.quiz_id), 'comment', new.user_id, new.quiz_id, null, null);
  return null;
end $$;
create or replace function public.trg_notif_follow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform notify(new.following_id, 'follow', new.follower_id, null, null, null);
  else delete from notifications where type = 'follow' and user_id = old.following_id and actor_id = old.follower_id; end if;
  return null;
end $$;
create or replace function public.trg_notif_reaction() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify((select user_id from statuses where id = new.status_id), 'reaction', new.user_id, null, null, new.status_id);
  return null;
end $$;
create or replace function public.trg_notif_message() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'quiz' and new.quiz_id is not null then
    perform notify((select creator_id from quizzes where id = new.quiz_id), 'share', new.sender_id, new.quiz_id, null, null);
  elsif new.kind = 'challenge' and new.challenge_id is not null then
    perform notify((select creator_id from challenges where id = new.challenge_id), 'share', new.sender_id, null, new.challenge_id, null);
  end if;
  return null;
end $$;
create or replace function public.trg_notif_invite() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.invited_by is not null then perform notify(new.user_id, 'challenge_invite', new.invited_by, null, new.challenge_id, null); end if;
  return null;
end $$;
create or replace function public.trg_notif_quiz() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    perform notify(new.creator_id, 'quiz_published', null, new.id, null, null);
  end if;
  return null;
end $$;
create or replace function public.trg_notif_challenge() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify(new.creator_id, 'challenge_created', null, null, new.id, null);
  return null;
end $$;
create or replace function public.trg_notif_attempt() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'finished' and old.status is distinct from 'finished' and new.challenge_id is null then
    perform notify((select creator_id from quizzes where id = new.quiz_id), 'play', new.user_id, new.quiz_id, null, null);
  end if;
  return null;
end $$;
revoke all on function public.trg_notif_like(), public.trg_notif_comment(), public.trg_notif_follow(), public.trg_notif_reaction(),
  public.trg_notif_message(), public.trg_notif_invite(), public.trg_notif_quiz(), public.trg_notif_challenge(), public.trg_notif_attempt()
  from public, anon, authenticated;

drop trigger if exists notif_like on public.likes;
create trigger notif_like after insert or delete on public.likes for each row execute function public.trg_notif_like();
drop trigger if exists notif_comment on public.comments;
create trigger notif_comment after insert on public.comments for each row execute function public.trg_notif_comment();
drop trigger if exists notif_follow on public.follows;
create trigger notif_follow after insert or delete on public.follows for each row execute function public.trg_notif_follow();
drop trigger if exists notif_reaction on public.status_reactions;
create trigger notif_reaction after insert on public.status_reactions for each row execute function public.trg_notif_reaction();
drop trigger if exists notif_message on public.messages;
create trigger notif_message after insert on public.messages for each row execute function public.trg_notif_message();
drop trigger if exists notif_invite on public.challenge_participants;
create trigger notif_invite after insert on public.challenge_participants for each row execute function public.trg_notif_invite();
drop trigger if exists notif_quiz on public.quizzes;
create trigger notif_quiz after update on public.quizzes for each row execute function public.trg_notif_quiz();
drop trigger if exists notif_challenge on public.challenges;
create trigger notif_challenge after insert on public.challenges for each row execute function public.trg_notif_challenge();
drop trigger if exists notif_attempt on public.quiz_attempts;
create trigger notif_attempt after update on public.quiz_attempts for each row execute function public.trg_notif_attempt();

-- Nombre de notifications non vues (une pile « 3 personnes ont aimé… » compte pour 1).
create or replace function public.unread_notifications() returns integer
language sql stable security definer set search_path = public as $$
  select count(distinct group_key)::int from notifications where user_id = auth.uid() and read_at is null
$$;

create or replace function public.list_notifications(p_limit int default 40, p_before timestamptz default null)
returns table (group_key text, type text, quiz_id uuid, challenge_id uuid, status_id uuid, unread boolean, n bigint,
  last_at timestamptz, actors jsonb, actor_total bigint, quiz_title text, challenge_title text)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  base as (
    select n.* from notifications n, me
    where n.user_id = me.uid and n.created_at > now() - interval '90 days'
      and (n.actor_id is null or not exists (select 1 from blocks b where b.blocker_id = me.uid and b.blocked_id = n.actor_id))
  ),
  g as (
    select b.group_key, (b.read_at is null) as unread, min(b.type) as type,
           (array_agg(b.quiz_id))[1] as quiz_id, (array_agg(b.challenge_id))[1] as challenge_id, (array_agg(b.status_id))[1] as status_id,
           count(*) as n, max(b.created_at) as last_at, count(distinct b.actor_id) as actor_total
    from base b group by b.group_key, (b.read_at is null)
  )
  select g.group_key, g.type, g.quiz_id, g.challenge_id, g.status_id, g.unread, g.n, g.last_at,
    (select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', p.avatar_url) order by x.m desc)
       from (select a.actor_id, max(a.created_at) as m from base a
             where a.group_key = g.group_key and (a.read_at is null) = g.unread and a.actor_id is not null
             group by a.actor_id order by max(a.created_at) desc limit 3) x
       join profiles p on p.id = x.actor_id) as actors,
    g.actor_total,
    (select q.title from quizzes q where q.id = g.quiz_id) as quiz_title,
    (select c.title from challenges c where c.id = g.challenge_id) as challenge_title
  from g
  where (p_before is null or g.last_at < p_before)
  order by g.last_at desc
  limit least(greatest(p_limit, 1), 100)
$$;

create or replace function public.mark_notifications_read(p_keys text[] default null) returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_keys is null or group_key = any(p_keys))
$$;

revoke all on function public.unread_notifications(), public.list_notifications(int, timestamptz), public.mark_notifications_read(text[]) from public, anon;
grant execute on function public.unread_notifications(), public.list_notifications(int, timestamptz), public.mark_notifications_read(text[]) to authenticated;

-- Temps réel (filtré par RLS : chacun ne reçoit que les siennes).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
