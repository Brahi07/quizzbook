-- Statistiques de l'application : suivi anonyme des visites et installations PWA + agrégats réservés à l'admin.
-- Migration non destructive : deux nouvelles tables fermées (aucun accès direct), trois fonctions.

create table if not exists public.app_visits (
  day date not null default ((now() at time zone 'utc')::date),
  visitor uuid not null,
  user_id uuid references public.profiles(id) on delete set null,
  standalone boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (day, visitor)
);
create table if not exists public.pwa_installs (
  visitor uuid primary key,
  user_id uuid references public.profiles(id) on delete set null,
  source text not null default 'event' check (source in ('event','standalone')),
  platform text,
  created_at timestamptz not null default now()
);
create index if not exists pwa_installs_created_idx on public.pwa_installs (created_at);
alter table public.app_visits enable row level security;
alter table public.pwa_installs enable row level security;
revoke all on public.app_visits, public.pwa_installs from anon, authenticated;

-- Une ligne par appareil et par jour (identifiant aléatoire stocké sur l'appareil, aucune donnée personnelle).
create or replace function public.track_visit(p_visitor uuid, p_standalone boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_visitor is null then return; end if;
  insert into app_visits (visitor, user_id, standalone) values (p_visitor, auth.uid(), coalesce(p_standalone, false))
  on conflict (day, visitor) do update set
    user_id = coalesce(app_visits.user_id, excluded.user_id),
    standalone = app_visits.standalone or excluded.standalone;
  -- Application lancée en mode installé sans événement d'installation (iPhone, installation antérieure) : comptée une fois.
  if p_standalone then
    insert into pwa_installs (visitor, user_id, source) values (p_visitor, auth.uid(), 'standalone') on conflict (visitor) do nothing;
  end if;
exception when others then null;
end $$;

create or replace function public.track_install(p_visitor uuid, p_platform text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_visitor is null then return; end if;
  insert into pwa_installs (visitor, user_id, source, platform) values (p_visitor, auth.uid(), 'event', left(p_platform, 20))
  on conflict (visitor) do update set source = 'event', platform = coalesce(excluded.platform, pwa_installs.platform), user_id = coalesce(pwa_installs.user_id, excluded.user_id);
exception when others then null;
end $$;

-- Agrégats pour la page Statistiques : réservé aux administrateurs, série sur 2 × p_days jours (période + période précédente).
create or replace function public.admin_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n int := least(greatest(coalesce(p_days, 30), 7), 180); d0 date; res jsonb;
begin
  if not public.is_admin() then raise exception 'accès refusé'; end if;
  d0 := (now() at time zone 'utc')::date - (2 * n - 1);
  with days as (select generate_series(d0, (now() at time zone 'utc')::date, interval '1 day')::date as d),
  v as (select day d, count(*) visits, count(user_id) members, count(*) filter (where standalone) app_visits from app_visits where day >= d0 group by 1),
  i as (select (created_at at time zone 'utc')::date d, count(*) installs from pwa_installs where created_at >= d0 group by 1),
  qp as (select (finished_at at time zone 'utc')::date d,
           count(*) filter (where challenge_id is null) quiz_plays, count(*) filter (where challenge_id is not null) challenge_plays
         from quiz_attempts where status = 'finished' and finished_at >= d0 group by 1),
  qz as (select (published_at at time zone 'utc')::date d, count(*) quizzes from quizzes where status = 'published' and published_at >= d0 group by 1),
  ch as (select (created_at at time zone 'utc')::date d, count(*) challenges from challenges where created_at >= d0 group by 1),
  st as (select (created_at at time zone 'utc')::date d, count(*) statuses from statuses where created_at >= d0 group by 1),
  su as (select (created_at at time zone 'utc')::date d, count(*) signups from profiles where created_at >= d0 group by 1),
  ms as (select (created_at at time zone 'utc')::date d, count(*) messages from messages where created_at >= d0 group by 1),
  lk as (select (created_at at time zone 'utc')::date d, count(*) likes from likes where created_at >= d0 group by 1)
  select jsonb_build_object(
    'days', n,
    'tracking_since', (select min(day) from app_visits),
    'series', (select jsonb_agg(jsonb_build_object('d', days.d,
        'visits', coalesce(v.visits,0), 'members', coalesce(v.members,0), 'installs', coalesce(i.installs,0),
        'quiz_plays', coalesce(qp.quiz_plays,0), 'challenge_plays', coalesce(qp.challenge_plays,0),
        'quizzes', coalesce(qz.quizzes,0), 'challenges', coalesce(ch.challenges,0), 'statuses', coalesce(st.statuses,0),
        'signups', coalesce(su.signups,0), 'messages', coalesce(ms.messages,0), 'likes', coalesce(lk.likes,0)) order by days.d)
      from days left join v using (d) left join i using (d) left join qp using (d) left join qz using (d)
      left join ch using (d) left join st using (d) left join su using (d) left join ms using (d) left join lk using (d)),
    'totals', jsonb_build_object(
      'users', (select count(*) from profiles),
      'installs', (select count(*) from pwa_installs),
      'visits', (select count(*) from app_visits),
      'quizzes', (select count(*) from quizzes where status = 'published'),
      'challenges', (select count(*) from challenges),
      'quiz_plays', (select count(*) from quiz_attempts where status = 'finished' and challenge_id is null),
      'challenge_plays', (select count(*) from quiz_attempts where status = 'finished' and challenge_id is not null),
      'statuses', (select count(*) from statuses),
      'messages', (select count(*) from messages),
      'likes', (select count(*) from likes)),
    'top_quizzes', coalesce((select jsonb_agg(t) from (
        select q.id, q.title, count(*) plays from quiz_attempts a join quizzes q on q.id = a.quiz_id
        where a.status = 'finished' and a.finished_at >= (now() at time zone 'utc')::date - (n - 1)
        group by q.id, q.title order by count(*) desc, q.title limit 5) t), '[]'::jsonb)
  ) into res;
  return res;
end $$;

revoke all on function public.track_visit(uuid, boolean), public.track_install(uuid, text), public.admin_stats(int) from public;
grant execute on function public.track_visit(uuid, boolean), public.track_install(uuid, text) to anon, authenticated;
grant execute on function public.admin_stats(int) to authenticated;
