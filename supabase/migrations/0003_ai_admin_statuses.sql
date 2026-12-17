-- 0003 : IA, admin + sons, statuts, réponse question par question

-- ===== ADMIN =====
create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
create policy admins_self on public.admins for select to authenticated using (user_id = auth.uid());
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
insert into public.admins (user_id) values ('8b1cfd9e-9c24-4552-a464-2e6eb639f5bd');

-- ===== SONS =====
create table public.sound_settings (
  event text primary key check (event in ('correct','wrong','like','scroll','swipe')),
  url text, path text, updated_at timestamptz not null default now()
);
alter table public.sound_settings enable row level security;
create policy sounds_read on public.sound_settings for select to authenticated using (true);
create policy sounds_admin_write on public.sound_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
insert into public.sound_settings (event) values ('correct'),('wrong'),('like'),('scroll'),('swipe');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sounds','sounds',true,1048576, array['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/webm','audio/aac'])
on conflict (id) do nothing;
create policy sounds_bucket_insert on storage.objects for insert to authenticated with check (bucket_id = 'sounds' and public.is_admin());
create policy sounds_bucket_update on storage.objects for update to authenticated using (bucket_id = 'sounds' and public.is_admin());
create policy sounds_bucket_delete on storage.objects for delete to authenticated using (bucket_id = 'sounds' and public.is_admin());

-- ===== IA : journal d'usage (écriture par la fonction serveur uniquement) =====
create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('idea','text')),
  prompt_chars int not null,
  requested int not null,
  status text not null default 'pending' check (status in ('pending','done','error')),
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index ai_generations_user_idx on public.ai_generations (user_id, created_at desc);
alter table public.ai_generations enable row level security;
create policy ai_read_own on public.ai_generations for select to authenticated using (user_id = auth.uid());

-- ===== RÉPONSE QUESTION PAR QUESTION (réponse verrouillée dès qu'elle est donnée) =====
create or replace function public.answer_question(p_attempt_id uuid, p_question_id uuid, p_answer_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare att record; k uuid; ok boolean;
begin
  select * into att from quiz_attempts where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then raise exception 'tentative introuvable'; end if;
  if att.status = 'finished' then raise exception 'tentative terminée'; end if;
  if not exists (select 1 from quiz_questions where id = p_question_id and quiz_id = att.quiz_id) then raise exception 'question invalide'; end if;
  if not exists (select 1 from quiz_answers where id = p_answer_id and question_id = p_question_id) then raise exception 'réponse invalide'; end if;
  if exists (select 1 from quiz_attempt_answers where attempt_id = p_attempt_id and question_id = p_question_id) then raise exception 'question déjà répondue'; end if;
  select answer_id into k from quiz_answer_keys where question_id = p_question_id;
  ok := (k = p_answer_id);
  insert into quiz_attempt_answers (attempt_id, question_id, answer_id, is_correct) values (p_attempt_id, p_question_id, p_answer_id, ok);
  return jsonb_build_object('is_correct', ok, 'correct_answer_id', k);
end $$;
revoke all on function public.answer_question(uuid, uuid, uuid) from public, anon;
grant execute on function public.answer_question(uuid, uuid, uuid) to authenticated;

-- submit_attempt : les réponses déjà verrouillées priment (on conflict do nothing)
create or replace function public.submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  att record; v_total int; v_correct int := 0; elapsed int; pct numeric(5,2); rec record; is_new_record boolean := false; review jsonb;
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

  select * into rec from personal_records where user_id = auth.uid() and quiz_id = att.quiz_id;
  if not found then
    insert into personal_records (user_id, quiz_id, best_score, best_pct, best_time_ms) values (auth.uid(), att.quiz_id, v_correct, pct, elapsed);
    is_new_record := true;
  elsif v_correct > rec.best_score or (v_correct = rec.best_score and elapsed < coalesce(rec.best_time_ms, 2147483647)) then
    update personal_records set best_score = v_correct, best_pct = pct, best_time_ms = elapsed, attempts = attempts + 1, updated_at = now() where user_id = auth.uid() and quiz_id = att.quiz_id;
    is_new_record := true;
  else
    update personal_records set attempts = attempts + 1, updated_at = now() where user_id = auth.uid() and quiz_id = att.quiz_id;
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
    'duration_ms', elapsed, 'new_record', is_new_record, 'review', review);
end $$;

-- ===== STATUTS =====
create type public.status_visibility as enum ('public','followers','contacts','selected','except');
create type public.status_kind as enum ('text','image','video','link','quiz');

create table public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind public.status_kind not null,
  body text check (char_length(body) <= 700),
  bg_color text not null default '#8b5cf6' check (bg_color ~ '^#[0-9a-fA-F]{6}$'),
  media_path text,
  link_url text check (link_url is null or link_url ~* '^https?://'),
  quiz_id uuid references public.quizzes(id) on delete set null,
  visibility public.status_visibility not null default 'public',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint status_content check (
    (kind = 'text' and body is not null) or (kind in ('image','video') and media_path is not null)
    or (kind = 'link' and link_url is not null) or (kind = 'quiz' and quiz_id is not null))
);
create index statuses_user_idx on public.statuses (user_id, created_at desc);
create index statuses_expiry_idx on public.statuses (expires_at);

create table public.status_audience (
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (status_id, user_id)
);
create table public.status_views (
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);
create table public.status_reactions (
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 8),
  created_at timestamptz not null default now(),
  primary key (status_id, user_id)
);

-- Règle de visibilité unique, appliquée côté serveur (RLS + stockage)
create or replace function public.can_view_status(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from statuses s where s.id = sid and (
      s.user_id = auth.uid()
      or (s.expires_at > now() and case s.visibility
        when 'public' then true
        when 'followers' then exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = s.user_id)
        when 'contacts' then exists (select 1 from follows f where f.follower_id = auth.uid() and f.following_id = s.user_id)
                         and exists (select 1 from follows f where f.follower_id = s.user_id and f.following_id = auth.uid())
        when 'selected' then exists (select 1 from status_audience a where a.status_id = s.id and a.user_id = auth.uid())
        when 'except' then not exists (select 1 from status_audience a where a.status_id = s.id and a.user_id = auth.uid())
        else false end)))
$$;
revoke all on function public.can_view_status(uuid) from public, anon;
grant execute on function public.can_view_status(uuid) to authenticated;

create or replace function public.limit_statuses() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from statuses where user_id = new.user_id and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'limite de 30 statuts par 24 h atteinte';
  end if;
  return new;
end $$;
revoke all on function public.limit_statuses() from public, anon, authenticated;
create trigger statuses_limit before insert on public.statuses for each row execute function public.limit_statuses();

alter table public.statuses enable row level security;
alter table public.status_audience enable row level security;
alter table public.status_views enable row level security;
alter table public.status_reactions enable row level security;

create policy statuses_read on public.statuses for select to authenticated using (public.can_view_status(id));
create policy statuses_insert on public.statuses for insert to authenticated with check (
  user_id = auth.uid()
  and (quiz_id is null or exists (select 1 from quizzes z where z.id = quiz_id and z.status = 'published'))
  and (media_path is null or media_path like auth.uid()::text || '/%'));
create policy statuses_delete on public.statuses for delete to authenticated using (user_id = auth.uid());

create policy audience_owner on public.status_audience for all to authenticated
  using (exists (select 1 from statuses s where s.id = status_id and s.user_id = auth.uid()))
  with check (exists (select 1 from statuses s where s.id = status_id and s.user_id = auth.uid()));

create policy views_insert on public.status_views for insert to authenticated with check (viewer_id = auth.uid() and public.can_view_status(status_id));
create policy views_read on public.status_views for select to authenticated using (
  viewer_id = auth.uid() or exists (select 1 from statuses s where s.id = status_id and s.user_id = auth.uid()));

create policy reactions_write on public.status_reactions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_view_status(status_id));
create policy reactions_read on public.status_reactions for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from statuses s where s.id = status_id and s.user_id = auth.uid()));

revoke update on public.statuses from authenticated, anon;

-- Médias des statuts : bucket privé, lecture soumise à la même règle de visibilité
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('statuses','statuses',false,52428800, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do nothing;
create policy statuses_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'statuses' and (storage.foldername(name))[1] = auth.uid()::text);
create policy statuses_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'statuses' and (storage.foldername(name))[1] = auth.uid()::text);
create policy statuses_obj_read on storage.objects for select to authenticated using (
  bucket_id = 'statuses' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.statuses s where s.media_path = name and public.can_view_status(s.id))));
