-- 0007 : fond d'image des quiz, blocages, défis (résultats séparés des records personnels)

-- ===== Fond d'image des quiz =====
alter table public.quizzes add column if not exists bg_image_path text;
grant insert (bg_image_path), update (bg_image_path) on public.quizzes to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quiz-backgrounds', 'quiz-backgrounds', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists qbg_insert on storage.objects;
drop policy if exists qbg_update on storage.objects;
drop policy if exists qbg_delete on storage.objects;
create policy qbg_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quiz-backgrounds' and (storage.foldername(name))[1] = auth.uid()::text);
create policy qbg_update on storage.objects for update to authenticated
  using (bucket_id = 'quiz-backgrounds' and (storage.foldername(name))[1] = auth.uid()::text);
create policy qbg_delete on storage.objects for delete to authenticated
  using (bucket_id = 'quiz-backgrounds' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== Blocages =====
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
revoke all on public.blocks from anon;
create policy blocks_read_own on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy blocks_insert_own on public.blocks for insert to authenticated with check (blocker_id = auth.uid());
create policy blocks_delete_own on public.blocks for delete to authenticated using (blocker_id = auth.uid());

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;
revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

-- ===== Défis =====
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  visibility text not null default 'public' check (visibility in ('public','invite')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_attempts int not null default 1 check (max_attempts between 1 and 10),
  participant_count int not null default 0,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited','accepted','declined')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create table if not exists public.challenge_results (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_id uuid not null unique references public.quiz_attempts(id) on delete cascade,
  score int not null, total int not null, pct numeric(5,2) not null, duration_ms int not null,
  created_at timestamptz not null default now()
);
create index if not exists challenges_public_idx on public.challenges (visibility, created_at desc);
create index if not exists challenges_creator_idx on public.challenges (creator_id);
create index if not exists challenge_participants_user_idx on public.challenge_participants (user_id, status);
create index if not exists challenge_results_rank_idx on public.challenge_results (challenge_id, user_id, score desc, duration_ms);

alter table public.quiz_attempts add column if not exists challenge_id uuid references public.challenges(id) on delete set null;
create index if not exists quiz_attempts_challenge_idx on public.quiz_attempts (challenge_id, user_id) where challenge_id is not null;

alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.challenge_results enable row level security;
revoke all on public.challenges, public.challenge_participants, public.challenge_results from anon;
revoke insert, update on public.challenges from authenticated;
revoke insert, update, delete on public.challenge_participants from authenticated;
revoke insert, update, delete on public.challenge_results from authenticated;

create or replace function public.can_see_challenge(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges c where c.id = cid and (
    c.visibility = 'public' or c.creator_id = auth.uid()
    or exists (select 1 from challenge_participants p where p.challenge_id = c.id and p.user_id = auth.uid())));
$$;
create or replace function public.is_challenge_creator(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges where id = cid and creator_id = auth.uid());
$$;
revoke execute on function public.can_see_challenge(uuid), public.is_challenge_creator(uuid) from public, anon;
grant execute on function public.can_see_challenge(uuid), public.is_challenge_creator(uuid) to authenticated;

create policy challenges_read on public.challenges for select to authenticated using (public.can_see_challenge(id));
create policy challenges_delete_own on public.challenges for delete to authenticated using (creator_id = auth.uid());
create policy cp_read on public.challenge_participants for select to authenticated
  using (user_id = auth.uid() or public.is_challenge_creator(challenge_id));
create policy cr_read_own on public.challenge_results for select to authenticated using (user_id = auth.uid());

create or replace function public.sync_participant_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(new.challenge_id, old.challenge_id);
begin
  update challenges set participant_count = (select count(*) from challenge_participants where challenge_id = cid and status = 'accepted') where id = cid;
  return null;
end $$;
drop trigger if exists trg_sync_participant_count on public.challenge_participants;
create trigger trg_sync_participant_count after insert or update or delete on public.challenge_participants
  for each row execute function public.sync_participant_count();

create or replace function public.create_challenge(p_quiz uuid, p_title text, p_description text, p_visibility text,
  p_starts timestamptz, p_ends timestamptz, p_max_attempts int) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; recent int;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if not exists (select 1 from quizzes where id = p_quiz and status = 'published') then raise exception 'quiz indisponible : il doit être publié'; end if;
  select count(*) into recent from challenges where creator_id = auth.uid() and created_at > now() - interval '1 day';
  if recent >= 20 then raise exception 'limite de 20 défis par jour atteinte'; end if;
  insert into challenges (creator_id, quiz_id, title, description, visibility, starts_at, ends_at, max_attempts)
  values (auth.uid(), p_quiz, btrim(p_title), nullif(btrim(coalesce(p_description,'')), ''), coalesce(p_visibility,'public'),
          coalesce(p_starts, now()), p_ends, coalesce(p_max_attempts, 1))
  returning id into cid;
  insert into challenge_participants (challenge_id, user_id, status) values (cid, auth.uid(), 'accepted');
  return cid;
end $$;

create or replace function public.join_challenge(p_challenge uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  select * into c from challenges where id = p_challenge;
  if not found then raise exception 'défi introuvable'; end if;
  if c.ends_at is not null and now() > c.ends_at then raise exception 'ce défi est terminé'; end if;
  if c.visibility = 'public' or c.creator_id = auth.uid() or exists (select 1 from challenge_participants where challenge_id = c.id and user_id = auth.uid()) then
    insert into challenge_participants (challenge_id, user_id, status) values (c.id, auth.uid(), 'accepted')
    on conflict (challenge_id, user_id) do update set status = 'accepted';
  else
    raise exception 'défi sur invitation uniquement';
  end if;
end $$;

create or replace function public.respond_challenge(p_challenge uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update challenge_participants set status = case when p_accept then 'accepted' else 'declined' end
  where challenge_id = p_challenge and user_id = auth.uid();
  if not found then raise exception 'invitation introuvable'; end if;
end $$;

create or replace function public.invite_to_challenge(p_challenge uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; u uuid;
begin
  select * into c from challenges where id = p_challenge;
  if not found then raise exception 'défi introuvable'; end if;
  if not (c.creator_id = auth.uid() or exists (select 1 from challenge_participants where challenge_id = c.id and user_id = auth.uid() and status = 'accepted')) then
    raise exception 'tu dois participer au défi pour inviter';
  end if;
  if coalesce(array_length(p_users, 1), 0) > 50 then raise exception '50 invitations maximum à la fois'; end if;
  foreach u in array coalesce(p_users, '{}') loop
    continue when u = auth.uid() or public.is_blocked_between(auth.uid(), u) or not exists (select 1 from profiles where id = u);
    insert into challenge_participants (challenge_id, user_id, status, invited_by) values (c.id, u, 'invited', auth.uid()) on conflict do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.start_challenge_attempt(p_challenge uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record; aid uuid; used int; recent int;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  select * into c from challenges where id = p_challenge;
  if not found then raise exception 'défi introuvable'; end if;
  if now() < c.starts_at then raise exception 'ce défi n''a pas encore commencé'; end if;
  if c.ends_at is not null and now() > c.ends_at then raise exception 'ce défi est terminé'; end if;
  if c.visibility = 'invite' and c.creator_id <> auth.uid()
     and not exists (select 1 from challenge_participants where challenge_id = c.id and user_id = auth.uid() and status <> 'declined') then
    raise exception 'défi sur invitation uniquement';
  end if;
  if not exists (select 1 from quizzes where id = c.quiz_id and status = 'published') then raise exception 'quiz indisponible'; end if;
  select count(*) into used from quiz_attempts where challenge_id = c.id and user_id = auth.uid();
  if used >= c.max_attempts then raise exception 'nombre maximal de tentatives atteint'; end if;
  select count(*) into recent from quiz_attempts where user_id = auth.uid() and started_at > now() - interval '1 minute';
  if recent >= 20 then raise exception 'trop de tentatives, réessaie dans une minute'; end if;
  insert into challenge_participants (challenge_id, user_id, status) values (c.id, auth.uid(), 'accepted')
    on conflict (challenge_id, user_id) do update set status = 'accepted';
  insert into quiz_attempts (quiz_id, user_id, challenge_id) values (c.quiz_id, auth.uid(), c.id) returning id into aid;
  return aid;
end $$;

create or replace function public.challenge_leaderboard(p_challenge uuid)
returns table (rank bigint, user_id uuid, username text, avatar_url text, best_score int, total int, best_time_ms int, attempts bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_see_challenge(p_challenge) then raise exception 'défi introuvable'; end if;
  return query
  with best as (
    select distinct on (r.user_id) r.user_id, r.score, r.total, r.duration_ms
    from challenge_results r where r.challenge_id = p_challenge
    order by r.user_id, r.score desc, r.duration_ms asc),
  cnt as (select r.user_id, count(*) n from challenge_results r where r.challenge_id = p_challenge group by r.user_id)
  select rank() over (order by b.score desc, b.duration_ms asc), b.user_id, p.username, p.avatar_url, b.score, b.total, b.duration_ms, cnt.n
  from best b join profiles p on p.id = b.user_id join cnt on cnt.user_id = b.user_id
  order by 1, 3 limit 100;
end $$;

create or replace function public.my_challenge_state(p_challenge uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', (select status from challenge_participants where challenge_id = p_challenge and user_id = auth.uid()),
    'attempts_used', (select count(*) from quiz_attempts where challenge_id = p_challenge and user_id = auth.uid()));
$$;

revoke execute on function public.create_challenge(uuid, text, text, text, timestamptz, timestamptz, int), public.join_challenge(uuid),
  public.respond_challenge(uuid, boolean), public.invite_to_challenge(uuid, uuid[]), public.start_challenge_attempt(uuid),
  public.challenge_leaderboard(uuid), public.my_challenge_state(uuid), public.sync_participant_count() from public, anon;
grant execute on function public.create_challenge(uuid, text, text, text, timestamptz, timestamptz, int), public.join_challenge(uuid),
  public.respond_challenge(uuid, boolean), public.invite_to_challenge(uuid, uuid[]), public.start_challenge_attempt(uuid),
  public.challenge_leaderboard(uuid), public.my_challenge_state(uuid) to authenticated;

-- ===== submit_attempt : les tentatives de défi alimentent challenge_results, jamais personal_records =====
create or replace function public.submit_attempt(p_attempt_id uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  att record; c record; v_total int; v_correct int := 0; elapsed int; pct numeric(5,2); rec record; is_new_record boolean := false; review jsonb;
begin
  select * into att from quiz_attempts where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then raise exception 'tentative introuvable'; end if;
  if att.status = 'finished' then raise exception 'tentative déjà soumise'; end if;
  select count(*) into v_total from quiz_questions where quiz_id = att.quiz_id;
  elapsed := greatest((extract(epoch from (now() - att.started_at)) * 1000)::int, 0);
  if elapsed < v_total * 500 then raise exception 'soumission trop rapide'; end if;

  insert into quiz_attempt_answers (attempt_id, question_id, answer_id, is_correct)
  select att.id, qq.id, a.id, coalesce(k.answer_id = a.id, false)
  from quiz_questions qq
  left join lateral (
    select (e->>'answer_id')::uuid as answer_id from jsonb_array_elements(coalesce(p_answers,'[]'::jsonb)) e
    where (e->>'question_id')::uuid = qq.id limit 1
  ) given on true
  left join quiz_answers a on a.id = given.answer_id and a.question_id = qq.id
  left join quiz_answer_keys k on k.question_id = qq.id
  where qq.quiz_id = att.quiz_id
  on conflict (attempt_id, question_id) do nothing;

  select count(*) filter (where is_correct) into v_correct from quiz_attempt_answers where attempt_id = att.id;
  pct := case when v_total = 0 then 0 else round(v_correct * 100.0 / v_total, 2) end;
  update quiz_attempts set status = 'finished', score = v_correct, total = v_total, duration_ms = elapsed, finished_at = now() where id = att.id;
  update quizzes set play_count = play_count + 1 where id = att.quiz_id;

  if att.challenge_id is not null then
    select * into c from challenges where id = att.challenge_id;
    if found and (c.ends_at is null or now() <= c.ends_at + interval '10 minutes') then
      insert into challenge_results (challenge_id, user_id, attempt_id, score, total, pct, duration_ms)
      values (att.challenge_id, auth.uid(), att.id, v_correct, v_total, pct, elapsed);
    end if;
  else
    select * into rec from personal_records where user_id = auth.uid() and quiz_id = att.quiz_id;
    if not found then
      insert into personal_records (user_id, quiz_id, best_score, best_pct, best_time_ms, attempts) values (auth.uid(), att.quiz_id, v_correct, pct, elapsed, 1);
      is_new_record := true;
    elsif v_correct > rec.best_score or (v_correct = rec.best_score and elapsed < coalesce(rec.best_time_ms, 2147483647)) then
      update personal_records set best_score = v_correct, best_pct = pct, best_time_ms = elapsed, attempts = attempts + 1, updated_at = now() where user_id = auth.uid() and quiz_id = att.quiz_id;
      is_new_record := true;
    else
      update personal_records set attempts = attempts + 1, updated_at = now() where user_id = auth.uid() and quiz_id = att.quiz_id;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', qq.id, 'position', qq.position, 'text', qq.text, 'explanation', qq.explanation,
    'correct_answer_id', k.answer_id, 'given_answer_id', aa.answer_id, 'is_correct', coalesce(aa.is_correct,false)
  ) order by qq.position), '[]'::jsonb) into review
  from quiz_questions qq
  join quiz_answer_keys k on k.question_id = qq.id
  left join quiz_attempt_answers aa on aa.question_id = qq.id and aa.attempt_id = att.id
  where qq.quiz_id = att.quiz_id;

  return jsonb_build_object('score', v_correct, 'total', v_total, 'pct', pct, 'wrong', v_total - v_correct,
    'duration_ms', elapsed, 'new_record', is_new_record, 'review', review, 'challenge_id', att.challenge_id);
end $$;
