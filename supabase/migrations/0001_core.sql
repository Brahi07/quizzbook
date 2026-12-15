-- QuizzBook — migration 0001 : profils, quiz, tentatives, records, social de base

create extension if not exists pgcrypto;

-- ============ PROFILES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  qb_id text not null unique,
  username text not null,
  avatar_url text,
  bio text default '' check (char_length(bio) <= 300),
  created_at timestamptz not null default now(),
  constraint username_len check (char_length(username) between 2 and 30)
);
create index profiles_username_idx on public.profiles (lower(username));

create or replace function public.gen_qb_id() returns text
language plpgsql set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text; i int;
begin
  loop
    result := 'QB-';
    for i in 1..7 loop
      result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where qb_id = result);
  end loop;
  return result;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, qb_id, username, avatar_url)
  values (
    new.id,
    public.gen_qb_id(),
    coalesce(nullif(new.raw_user_meta_data->>'username',''), split_part(new.email,'@',1), 'joueur'),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============ QUIZ ============
create type public.quiz_status as enum ('draft','published');
create type public.quiz_difficulty as enum ('facile','moyen','difficile');

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text check (char_length(description) <= 500),
  category text not null,
  difficulty public.quiz_difficulty not null default 'moyen',
  status public.quiz_status not null default 'draft',
  timed boolean not null default false,
  question_count int not null default 0,
  play_count int not null default 0,
  like_count int not null default 0,
  comment_count int not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index quizzes_feed_idx on public.quizzes (published_at desc, id) where status = 'published';
create index quizzes_creator_idx on public.quizzes (creator_id, created_at desc);
create index quizzes_category_idx on public.quizzes (category, published_at desc) where status = 'published';

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  position int not null,
  text text not null check (char_length(text) between 1 and 500),
  explanation text check (char_length(explanation) <= 500),
  unique (quiz_id, position)
);

create table public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  position int not null,
  text text not null check (char_length(text) between 1 and 200),
  unique (question_id, position)
);
create index quiz_answers_q_idx on public.quiz_answers (question_id);

-- Les bonnes réponses vivent dans une table séparée, jamais lisible par les joueurs.
create table public.quiz_answer_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  answer_id uuid not null references public.quiz_answers(id) on delete cascade
);

-- ============ TENTATIVES ============
create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'started' check (status in ('started','finished')),
  score int,
  total int,
  duration_ms int,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, started_at desc);
create index quiz_attempts_quiz_idx on public.quiz_attempts (quiz_id, score desc, duration_ms);

create table public.quiz_attempt_answers (
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  answer_id uuid references public.quiz_answers(id) on delete set null,
  is_correct boolean not null,
  primary key (attempt_id, question_id)
);

create table public.personal_records (
  user_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  best_score int not null,
  best_pct numeric(5,2) not null,
  best_time_ms int,
  attempts int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, quiz_id)
);

-- ============ SOCIAL DE BASE ============
create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index follows_following_idx on public.follows (following_id);

create table public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, quiz_id)
);
create index likes_quiz_idx on public.likes (quiz_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index comments_quiz_idx on public.comments (quiz_id, created_at desc);

-- compteurs
create or replace function public.bump_like_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update quizzes set like_count = like_count + 1 where id = new.quiz_id;
  else update quizzes set like_count = greatest(like_count - 1, 0) where id = old.quiz_id; end if;
  return null;
end $$;
create trigger likes_count after insert or delete on public.likes
for each row execute function public.bump_like_count();

create or replace function public.bump_comment_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update quizzes set comment_count = comment_count + 1 where id = new.quiz_id;
  else update quizzes set comment_count = greatest(comment_count - 1, 0) where id = old.quiz_id; end if;
  return null;
end $$;
create trigger comments_count after insert or delete on public.comments
for each row execute function public.bump_comment_count();

-- ============ RPC : publication ============
create or replace function public.publish_quiz(p_quiz_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q record; n int;
begin
  select * into q from quizzes where id = p_quiz_id and creator_id = auth.uid();
  if not found then raise exception 'quiz introuvable'; end if;
  select count(*) into n from quiz_questions where quiz_id = p_quiz_id;
  if n < 1 then raise exception 'ajoute au moins une question'; end if;
  if exists (
    select 1 from quiz_questions qq
    where qq.quiz_id = p_quiz_id
      and ((select count(*) from quiz_answers a where a.question_id = qq.id) < 2
        or not exists (select 1 from quiz_answer_keys k where k.question_id = qq.id))
  ) then raise exception 'chaque question doit avoir au moins 2 réponses et une bonne réponse'; end if;
  update quizzes set status = 'published', published_at = coalesce(published_at, now()), question_count = n
  where id = p_quiz_id;
end $$;

-- ============ RPC : jeu (score toujours calculé côté serveur) ============
create or replace function public.start_attempt(p_quiz_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; recent int;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if not exists (select 1 from quizzes where id = p_quiz_id and status = 'published') then
    raise exception 'quiz indisponible';
  end if;
  select count(*) into recent from quiz_attempts
    where user_id = auth.uid() and started_at > now() - interval '1 minute';
  if recent >= 20 then raise exception 'trop de tentatives, réessaie dans une minute'; end if;
  insert into quiz_attempts (quiz_id, user_id) values (p_quiz_id, auth.uid()) returning id into aid;
  return aid;
end $$;

-- p_answers : [{"question_id": "...", "answer_id": "..."}, ...]
create or replace function public.submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  att record; v_total int; v_correct int := 0; elapsed int; pct numeric(5,2); rec record; is_new_record boolean := false;
  review jsonb;
begin
  select * into att from quiz_attempts where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then raise exception 'tentative introuvable'; end if;
  if att.status = 'finished' then raise exception 'tentative déjà soumise'; end if;

  select count(*) into v_total from quiz_questions where quiz_id = att.quiz_id;
  elapsed := greatest((extract(epoch from (now() - att.started_at)) * 1000)::int, 0);
  -- garde-fou anti-triche : au moins ~0,5 s par question
  if elapsed < v_total * 500 then raise exception 'soumission trop rapide'; end if;

  insert into quiz_attempt_answers (attempt_id, question_id, answer_id, is_correct)
  select att.id, qq.id, a.id, coalesce(k.answer_id = a.id, false)
  from quiz_questions qq
  left join lateral (
    select (e->>'answer_id')::uuid as answer_id
    from jsonb_array_elements(p_answers) e
    where (e->>'question_id')::uuid = qq.id limit 1
  ) given on true
  left join quiz_answers a on a.id = given.answer_id and a.question_id = qq.id
  left join quiz_answer_keys k on k.question_id = qq.id
  where qq.quiz_id = att.quiz_id;

  select count(*) filter (where is_correct) into v_correct from quiz_attempt_answers where attempt_id = att.id;
  pct := case when v_total = 0 then 0 else round(v_correct * 100.0 / v_total, 2) end;

  update quiz_attempts set status = 'finished', score = v_correct, total = v_total,
    duration_ms = elapsed, finished_at = now() where id = att.id;
  update quizzes set play_count = play_count + 1 where id = att.quiz_id;

  select * into rec from personal_records where user_id = auth.uid() and quiz_id = att.quiz_id;
  if not found then
    insert into personal_records (user_id, quiz_id, best_score, best_pct, best_time_ms)
    values (auth.uid(), att.quiz_id, v_correct, pct, elapsed);
    is_new_record := true;
  else
    if v_correct > rec.best_score or (v_correct = rec.best_score and elapsed < coalesce(rec.best_time_ms, 2147483647)) then
      update personal_records set best_score = v_correct, best_pct = pct, best_time_ms = elapsed,
        attempts = attempts + 1, updated_at = now() where user_id = auth.uid() and quiz_id = att.quiz_id;
      is_new_record := true;
    else
      update personal_records set attempts = attempts + 1, updated_at = now()
      where user_id = auth.uid() and quiz_id = att.quiz_id;
    end if;
  end if;

  -- correction révélée seulement après validation
  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', qq.id, 'position', qq.position, 'text', qq.text, 'explanation', qq.explanation,
    'correct_answer_id', k.answer_id, 'given_answer_id', aa.answer_id, 'is_correct', coalesce(aa.is_correct,false)
  ) order by qq.position), '[]'::jsonb) into review
  from quiz_questions qq
  join quiz_answer_keys k on k.question_id = qq.id
  left join quiz_attempt_answers aa on aa.question_id = qq.id and aa.attempt_id = att.id
  where qq.quiz_id = att.quiz_id;

  return jsonb_build_object('score', v_correct, 'total', v_total, 'pct', pct, 'wrong', v_total - v_correct,
    'duration_ms', elapsed, 'new_record', is_new_record, 'review', review);
end $$;

revoke all on function public.start_attempt(uuid), public.submit_attempt(uuid, jsonb), public.publish_quiz(uuid) from public, anon;
grant execute on function public.start_attempt(uuid), public.submit_attempt(uuid, jsonb), public.publish_quiz(uuid) to authenticated;
revoke all on function public.handle_new_user(), public.gen_qb_id(), public.bump_like_count(), public.bump_comment_count() from public, anon, authenticated;

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.quiz_answer_keys enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_answers enable row level security;
alter table public.personal_records enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;

create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy quizzes_read on public.quizzes for select to authenticated
  using (status = 'published' or creator_id = auth.uid());
create policy quizzes_insert on public.quizzes for insert to authenticated with check (creator_id = auth.uid() and status = 'draft');
create policy quizzes_update_own on public.quizzes for update to authenticated
  using (creator_id = auth.uid()) with check (creator_id = auth.uid());
create policy quizzes_delete_own on public.quizzes for delete to authenticated using (creator_id = auth.uid());

create policy questions_read on public.quiz_questions for select to authenticated
  using (exists (select 1 from quizzes z where z.id = quiz_id and (z.status = 'published' or z.creator_id = auth.uid())));
create policy questions_write on public.quiz_questions for all to authenticated
  using (exists (select 1 from quizzes z where z.id = quiz_id and z.creator_id = auth.uid()))
  with check (exists (select 1 from quizzes z where z.id = quiz_id and z.creator_id = auth.uid()));

create policy answers_read on public.quiz_answers for select to authenticated
  using (exists (select 1 from quiz_questions qq join quizzes z on z.id = qq.quiz_id
                 where qq.id = question_id and (z.status = 'published' or z.creator_id = auth.uid())));
create policy answers_write on public.quiz_answers for all to authenticated
  using (exists (select 1 from quiz_questions qq join quizzes z on z.id = qq.quiz_id where qq.id = question_id and z.creator_id = auth.uid()))
  with check (exists (select 1 from quiz_questions qq join quizzes z on z.id = qq.quiz_id where qq.id = question_id and z.creator_id = auth.uid()));

-- clés : visibles et modifiables uniquement par le créateur
create policy keys_creator on public.quiz_answer_keys for all to authenticated
  using (exists (select 1 from quiz_questions qq join quizzes z on z.id = qq.quiz_id where qq.id = question_id and z.creator_id = auth.uid()))
  with check (exists (select 1 from quiz_questions qq join quizzes z on z.id = qq.quiz_id where qq.id = question_id and z.creator_id = auth.uid()));

-- tentatives : lecture seule de ses propres lignes ; écriture uniquement via RPC
create policy attempts_read_own on public.quiz_attempts for select to authenticated using (user_id = auth.uid());
create policy attempt_answers_read_own on public.quiz_attempt_answers for select to authenticated
  using (exists (select 1 from quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy records_read on public.personal_records for select to authenticated using (true);

create policy follows_read on public.follows for select to authenticated using (true);
create policy follows_insert on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy follows_delete on public.follows for delete to authenticated using (follower_id = auth.uid());

create policy likes_read on public.likes for select to authenticated using (true);
create policy likes_insert on public.likes for insert to authenticated with check (user_id = auth.uid());
create policy likes_delete on public.likes for delete to authenticated using (user_id = auth.uid());

create policy comments_read on public.comments for select to authenticated using (true);
create policy comments_insert on public.comments for insert to authenticated with check (user_id = auth.uid());
create policy comments_delete on public.comments for delete to authenticated using (user_id = auth.uid());

-- Colonnes sensibles (statut, compteurs) : modifiables uniquement via RPC/triggers
revoke update on public.quizzes from authenticated, anon;
grant update (title, description, category, difficulty, timed) on public.quizzes to authenticated;
revoke update on public.profiles from authenticated, anon;
grant update (username, avatar_url, bio) on public.profiles to authenticated;
