-- QuizzBook — migration 0017 : agents IA autonomes (création et publication automatique de quiz)
-- Principes : un agent est un VRAI profil (auth.users + profiles, connexion impossible) ; ses quiz passent par les
-- mêmes tables que ceux des humains. Tout ce qui est sensible passe par des fonctions SECURITY DEFINER.
-- Les tables d'agents ne sont lisibles que par les administrateurs, jamais modifiables directement.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ============ Profil public : indication « Agent IA » ============
alter table public.profiles add column if not exists is_agent boolean not null default false;
alter table public.profiles add column if not exists agent_label text check (char_length(agent_label) <= 60);
-- Lecture publique de ces deux colonnes ; aucune écriture directe (pas de droit UPDATE pour les utilisateurs).
grant select (is_agent, agent_label) on public.profiles to authenticated, anon;

-- ============ Tables ============
create table public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active','paused','retired')),
  specialty text not null check (char_length(specialty) between 2 and 80),
  persona text not null default '' check (char_length(persona) <= 4000),
  quizzes_per_day int not null default 3 check (quizzes_per_day between 1 and 20),
  questions_per_quiz int not null default 10 check (questions_per_quiz between 3 and 30),
  difficulty text not null default 'mixte' check (difficulty in ('facile','moyen','difficile','mixte')),
  audience text not null default 'grand_public' check (audience in ('debutant','college','lycee','universitaire','grand_public')),
  choices_per_question int not null default 4 check (choices_per_question between 2 and 6),
  language text not null default 'français' check (char_length(language) between 2 and 30),
  subtopics text[] not null default '{}' check (cardinality(subtopics) <= 20),
  explanations boolean not null default true,
  use_web boolean not null default false,
  schedule_mode text not null default 'auto' check (schedule_mode in ('fixed','auto')),
  fixed_times text[] not null default '{}' check (cardinality(fixed_times) <= 20),
  window_start time not null default '08:00',
  window_end time not null default '21:00',
  days int[] not null default '{1,2,3,4,5,6,7}',
  timezone text not null default 'Africa/Ouagadougou',
  pauses jsonb not null default '[]',
  max_attempts int not null default 3 check (max_attempts between 1 and 6),
  max_attempts_per_day int not null default 15 check (max_attempts_per_day between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (window_start < window_end)
);

create table public.agent_global (
  id int primary key check (id = 1),
  enabled boolean not null default true,
  daily_attempt_cap int not null default 60 check (daily_attempt_cap between 1 and 2000),
  monthly_token_budget bigint check (monthly_token_budget is null or monthly_token_budget >= 0),
  updated_at timestamptz not null default now()
);
insert into public.agent_global (id) values (1) on conflict do nothing;

create table public.agent_jobs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.ai_agents(id) on delete cascade,
  slot_key text not null,
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (status in ('pending','running','done','failed','skipped','cancelled')),
  manual boolean not null default false,
  attempts int not null default 0,
  next_attempt_at timestamptz,
  locked_until timestamptz,
  quiz_id uuid references public.quizzes(id) on delete set null,
  topic text,
  error text,
  model text,
  duration_ms int,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique (agent_id, slot_key)            -- un créneau = une seule tâche : pas de doublon de publication
);
create index agent_jobs_due_idx on public.agent_jobs (status, scheduled_for);
create index agent_jobs_agent_idx on public.agent_jobs (agent_id, scheduled_for desc);

create table public.agent_usage (
  id bigint generated always as identity primary key,
  agent_id uuid references public.ai_agents(id) on delete cascade,
  job_id uuid references public.agent_jobs(id) on delete set null,
  kind text not null check (kind in ('attempt','research','generate','verify')),
  model text,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  ok boolean not null default true,
  at timestamptz not null default now()
);
create index agent_usage_at_idx on public.agent_usage (at desc);
create index agent_usage_agent_idx on public.agent_usage (agent_id, at desc);

create table public.agent_logs (
  id bigint generated always as identity primary key,
  agent_id uuid references public.ai_agents(id) on delete cascade,
  job_id uuid references public.agent_jobs(id) on delete set null,
  level text not null default 'info' check (level in ('info','warn','error')),
  message text not null check (char_length(message) <= 600),
  at timestamptz not null default now()
);
create index agent_logs_agent_idx on public.agent_logs (agent_id, at desc);

-- ============ RLS : lecture réservée aux administrateurs, aucune écriture directe ============
alter table public.ai_agents enable row level security;
alter table public.agent_global enable row level security;
alter table public.agent_jobs enable row level security;
alter table public.agent_usage enable row level security;
alter table public.agent_logs enable row level security;
revoke all on public.ai_agents, public.agent_global, public.agent_jobs, public.agent_usage, public.agent_logs from anon, authenticated;
grant select on public.ai_agents, public.agent_global, public.agent_jobs, public.agent_usage, public.agent_logs to authenticated;
create policy agents_admin_read on public.ai_agents for select to authenticated using (public.is_admin());
create policy agent_global_admin_read on public.agent_global for select to authenticated using (public.is_admin());
create policy agent_jobs_admin_read on public.agent_jobs for select to authenticated using (public.is_admin());
create policy agent_usage_admin_read on public.agent_usage for select to authenticated using (public.is_admin());
create policy agent_logs_admin_read on public.agent_logs for select to authenticated using (public.is_admin());

-- Photo d'un agent : l'administrateur peut écrire dans le dossier d'avatar d'un agent (et seulement d'un agent).
create policy avatars_admin_agent_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and public.is_admin() and exists (select 1 from public.ai_agents a where a.user_id::text = (storage.foldername(name))[1]));
create policy avatars_admin_agent_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and public.is_admin() and exists (select 1 from public.ai_agents a where a.user_id::text = (storage.foldername(name))[1]));
create policy avatars_admin_agent_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_admin() and exists (select 1 from public.ai_agents a where a.user_id::text = (storage.foldername(name))[1]));

-- Secret interne du planificateur (jamais exposé au navigateur ; lu seulement par la base et la fonction serveur).
do $$ begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'agent_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'agent_cron_secret', 'Secret interne du planificateur des agents IA');
  end if;
end $$;
create or replace function public.get_agent_secret() returns text
language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'agent_cron_secret' limit 1
$$;

create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'réservé aux administrateurs' using errcode = '42501'; end if;
end $$;

-- ============ Configuration d'un agent (validation centralisée) ============
create or replace function public.agent_apply(p_agent uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.ai_agents; t text; ts text[]; ds int[]; pz jsonb := null; x jsonb; hd text; qb text;
begin
  select * into a from public.ai_agents where id = p_agent for update;
  if not found then raise exception 'agent introuvable'; end if;

  if p ? 'specialty' then a.specialty := btrim(coalesce(p->>'specialty', '')); end if;
  if p ? 'persona' then a.persona := btrim(coalesce(p->>'persona', '')); end if;
  if p ? 'quizzes_per_day' then a.quizzes_per_day := (p->>'quizzes_per_day')::int; end if;
  if p ? 'questions_per_quiz' then a.questions_per_quiz := (p->>'questions_per_quiz')::int; end if;
  if p ? 'difficulty' then a.difficulty := p->>'difficulty'; end if;
  if p ? 'audience' then a.audience := p->>'audience'; end if;
  if p ? 'choices_per_question' then a.choices_per_question := (p->>'choices_per_question')::int; end if;
  if p ? 'language' then a.language := btrim(coalesce(p->>'language', '')); end if;
  if p ? 'explanations' then a.explanations := (p->>'explanations')::boolean; end if;
  if p ? 'use_web' then a.use_web := (p->>'use_web')::boolean; end if;
  if p ? 'schedule_mode' then a.schedule_mode := p->>'schedule_mode'; end if;
  if p ? 'window_start' then a.window_start := (p->>'window_start')::time; end if;
  if p ? 'window_end' then a.window_end := (p->>'window_end')::time; end if;
  if p ? 'max_attempts' then a.max_attempts := (p->>'max_attempts')::int; end if;
  if p ? 'max_attempts_per_day' then a.max_attempts_per_day := (p->>'max_attempts_per_day')::int; end if;
  if p ? 'timezone' then
    a.timezone := p->>'timezone';
    if not exists (select 1 from pg_timezone_names where name = a.timezone) then raise exception 'fuseau horaire inconnu'; end if;
  end if;
  if p ? 'subtopics' then
    a.subtopics := array(select left(btrim(s), 60) from jsonb_array_elements_text(p->'subtopics') s where btrim(s) <> '');
  end if;
  if p ? 'fixed_times' then
    ts := array(select distinct s from jsonb_array_elements_text(p->'fixed_times') s order by s);
    foreach t in array ts loop
      if t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'horaire invalide : %', t; end if;
    end loop;
    a.fixed_times := ts;
  end if;
  if p ? 'days' then
    ds := array(select d from (select distinct s::int d from jsonb_array_elements_text(p->'days') s) q order by d);
    if cardinality(ds) = 0 or ds[1] < 1 or ds[cardinality(ds)] > 7 then raise exception 'jours de publication invalides'; end if;
    a.days := ds;
  end if;
  if p ? 'pauses' then
    if jsonb_typeof(p->'pauses') <> 'array' or jsonb_array_length(p->'pauses') > 12 then raise exception 'périodes d''inactivité invalides'; end if;
    pz := '[]'::jsonb;
    for x in select * from jsonb_array_elements(p->'pauses') loop
      if (x->>'from')::date > (x->>'to')::date then raise exception 'période d''inactivité invalide'; end if;
      pz := pz || jsonb_build_array(jsonb_build_object('from', (x->>'from')::date, 'to', (x->>'to')::date));
    end loop;
    a.pauses := pz;
  end if;

  if a.schedule_mode = 'fixed' then
    if cardinality(a.fixed_times) = 0 then raise exception 'ajoute au moins un horaire de publication'; end if;
    a.quizzes_per_day := cardinality(a.fixed_times);   -- en mode programmé, le nombre de quiz = le nombre d'horaires
  end if;

  update public.ai_agents set
    specialty = a.specialty, persona = a.persona, quizzes_per_day = a.quizzes_per_day, questions_per_quiz = a.questions_per_quiz,
    difficulty = a.difficulty, audience = a.audience, choices_per_question = a.choices_per_question, language = a.language,
    subtopics = a.subtopics, explanations = a.explanations, use_web = a.use_web, schedule_mode = a.schedule_mode,
    fixed_times = a.fixed_times, window_start = a.window_start, window_end = a.window_end, days = a.days, timezone = a.timezone,
    pauses = a.pauses, max_attempts = a.max_attempts, max_attempts_per_day = a.max_attempts_per_day, updated_at = now()
  where id = p_agent;

  -- Identité publique (profil)
  update public.profiles set agent_label = left(a.specialty, 60) where id = a.user_id;
  if p ? 'name' then update public.profiles set username = btrim(p->>'name') where id = a.user_id; end if;
  if p ? 'bio' then update public.profiles set bio = left(btrim(coalesce(p->>'bio', '')), 300) where id = a.user_id; end if;
  if p ? 'handle' and nullif(btrim(p->>'handle'), '') is not null then
    hd := upper(btrim(p->>'handle'));
    if hd !~ '^[A-Z0-9_-]{3,12}$' then raise exception 'identifiant invalide (3 à 12 lettres, chiffres, - ou _)'; end if;
    qb := 'QB-' || hd;
    if exists (select 1 from public.profiles where qb_id = qb and id <> a.user_id) then raise exception 'cet identifiant est déjà utilisé'; end if;
    update public.profiles set qb_id = qb where id = a.user_id;
  end if;

  perform public.agent_plan(p_agent, true);
end $$;

-- ============ Planification du jour (idempotente) ============
create or replace function public.agent_plan(p_agent uuid, p_force boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  a public.ai_agents; g public.agent_global; d date; k int; n int; i int; remaining int; planned int := 0;
  s timestamptz; e timestamptz; seg interval; slot timestamptz; t text; x jsonb; late boolean;
begin
  select * into a from public.ai_agents where id = p_agent;
  if not found then return 0; end if;
  select * into g from public.agent_global where id = 1;
  d := (now() at time zone a.timezone)::date;

  if p_force then
    update public.agent_jobs set status = 'cancelled', error = 'replanifié', finished_at = now()
    where agent_id = p_agent and status = 'pending' and not manual and slot_key like d::text || '%';
  end if;
  if a.status <> 'active' or not g.enabled then return 0; end if;
  if not (extract(isodow from d)::int = any (a.days)) then return 0; end if;
  for x in select * from jsonb_array_elements(a.pauses) loop
    if d between (x->>'from')::date and (x->>'to')::date then return 0; end if;
  end loop;

  if a.schedule_mode = 'fixed' then
    foreach t in array a.fixed_times loop
      slot := ((d::text || ' ' || t)::timestamp) at time zone a.timezone;
      late := slot < now() - interval '60 minutes';
      insert into public.agent_jobs (agent_id, slot_key, scheduled_for, status, error, finished_at)
      values (p_agent, d::text || '@' || t, slot, case when late then 'skipped' else 'pending' end,
              case when late then 'créneau déjà passé à la planification' end, case when late then now() end)
      on conflict (agent_id, slot_key) do update
        set status = 'pending', scheduled_for = excluded.scheduled_for, error = null, finished_at = null, attempts = 0, next_attempt_at = null
        where public.agent_jobs.status = 'cancelled' and excluded.status = 'pending';
      get diagnostics k = row_count;
      planned := planned + k;
    end loop;
  else
    if not p_force and exists (select 1 from public.agent_jobs where agent_id = p_agent and not manual and slot_key like d::text || '#%' and status <> 'cancelled') then
      return 0;
    end if;
    select count(*) into k from public.agent_jobs where agent_id = p_agent and status in ('done','running') and slot_key like d::text || '%';
    remaining := a.quizzes_per_day - k;
    s := greatest(((d::text || ' ' || a.window_start)::timestamp) at time zone a.timezone, now() + interval '2 minutes');
    e := ((d::text || ' ' || a.window_end)::timestamp) at time zone a.timezone;
    if e > s and remaining > 0 then
      n := least(remaining, floor(extract(epoch from (e - s)) / 600)::int);    -- au moins ~10 minutes par créneau
      if n > 0 then
        seg := (e - s) / n;
        for i in 0 .. n - 1 loop
          slot := s + seg * i + seg * (0.15 + random() * 0.7);                  -- un créneau par tranche : jamais deux quiz collés
          insert into public.agent_jobs (agent_id, slot_key, scheduled_for)
          values (p_agent, d::text || '#' || substr(gen_random_uuid()::text, 1, 8), slot);
          planned := planned + 1;
        end loop;
      end if;
    end if;
  end if;
  return planned;
end $$;

-- ============ Envoi d'une tâche au moteur (Edge Function) ============
create or replace function public.agent_dispatch_job(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.agent_jobs set next_attempt_at = now() + interval '3 minutes' where id = p_job and status = 'pending';
  perform net.http_post(
    url := 'https://ojwezgkzncfjmhmhuygb.supabase.co/functions/v1/agent-engine',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-agent-secret', public.get_agent_secret()),
    body := jsonb_build_object('action', 'run_job', 'job_id', p_job),
    timeout_milliseconds := 10000
  );
end $$;

-- ============ Planificateur (appelé chaque minute par pg_cron) ============
create or replace function public.agent_tick() returns void
language plpgsql security definer set search_path = public as $$
declare r record; g public.agent_global;
begin
  select * into g from public.agent_global where id = 1;
  if not g.enabled then return; end if;
  for r in select id from public.ai_agents where status = 'active' loop
    begin perform public.agent_plan(r.id, false);
    exception when others then
      insert into public.agent_logs (agent_id, level, message) values (r.id, 'error', 'planification : ' || left(sqlerrm, 300));
    end;
  end loop;
  -- Créneaux manqués depuis plus de 6 h : abandonnés (on ne publie pas un quiz « du matin » le soir).
  update public.agent_jobs set status = 'skipped', error = 'créneau manqué (expiré)', finished_at = now()
  where status = 'pending' and scheduled_for < now() - interval '6 hours';
  -- Reprise après panne : une tâche « en cours » dont le verrou a expiré est remise en file.
  update public.agent_jobs set status = 'pending', next_attempt_at = now(), locked_until = null, error = 'interrompue, reprise automatique'
  where status = 'running' and locked_until < now();
  for r in
    select j.id from public.agent_jobs j join public.ai_agents a on a.id = j.agent_id
    where a.status = 'active' and j.status = 'pending' and j.scheduled_for <= now() and coalesce(j.next_attempt_at, j.scheduled_for) <= now()
    order by j.scheduled_for limit 3
  loop
    perform public.agent_dispatch_job(r.id);
  end loop;
end $$;

create or replace function public.agent_prune() returns void
language sql security definer set search_path = public as $$
  delete from public.agent_logs where at < now() - interval '90 days';
  delete from public.agent_usage where at < now() - interval '120 days';
  delete from public.agent_jobs where status in ('failed','skipped','cancelled') and created_at < now() - interval '90 days';
$$;

-- ============ Verrouillage d'une tâche par le moteur ============
create or replace function public.agent_claim_job(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  j public.agent_jobs; a public.ai_agents; g public.agent_global; n int; tok bigint; day_start timestamptz; prof record;
begin
  select * into j from public.agent_jobs where id = p_job for update skip locked;
  if not found then return jsonb_build_object('ok', false, 'reason', 'tâche introuvable ou déjà prise'); end if;
  if not (j.status = 'pending' or (j.status = 'running' and j.locked_until < now())) then
    return jsonb_build_object('ok', false, 'reason', 'tâche déjà traitée (' || j.status || ')');
  end if;
  select * into a from public.ai_agents where id = j.agent_id;
  select * into g from public.agent_global where id = 1;
  if a.status <> 'active' or not g.enabled then return jsonb_build_object('ok', false, 'reason', 'agent suspendu'); end if;

  if j.attempts >= a.max_attempts then
    update public.agent_jobs set status = 'failed', error = coalesce(j.error, 'échec') || ' (tentatives épuisées)', finished_at = now(), locked_until = null where id = j.id;
    insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, j.id, 'error', 'tentatives épuisées');
    return jsonb_build_object('ok', false, 'reason', 'tentatives épuisées');
  end if;

  day_start := (((now() at time zone a.timezone)::date)::timestamp) at time zone a.timezone;
  select count(*) into n from public.agent_jobs where agent_id = a.id and status = 'done' and finished_at >= day_start;
  if n >= a.quizzes_per_day then
    update public.agent_jobs set status = 'cancelled', error = 'objectif du jour déjà atteint', finished_at = now() where id = j.id;
    return jsonb_build_object('ok', false, 'reason', 'objectif du jour atteint');
  end if;

  -- Plafonds de consommation (par agent, global, budget mensuel de jetons)
  select count(*) into n from public.agent_usage where agent_id = a.id and kind = 'attempt' and at > now() - interval '24 hours';
  if n >= a.max_attempts_per_day then
    update public.agent_jobs set next_attempt_at = now() + interval '30 minutes', error = 'plafond quotidien de l''agent atteint' where id = j.id;
    insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, j.id, 'warn', 'plafond quotidien de tentatives atteint');
    return jsonb_build_object('ok', false, 'reason', 'plafond agent');
  end if;
  select count(*) into n from public.agent_usage where kind = 'attempt' and at > now() - interval '24 hours';
  if n >= g.daily_attempt_cap then
    update public.agent_jobs set next_attempt_at = now() + interval '30 minutes', error = 'plafond global quotidien atteint' where id = j.id;
    insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, j.id, 'warn', 'plafond global quotidien atteint');
    return jsonb_build_object('ok', false, 'reason', 'plafond global');
  end if;
  if g.monthly_token_budget is not null then
    select coalesce(sum(tokens_in + tokens_out), 0) into tok from public.agent_usage where at >= date_trunc('month', now());
    if tok >= g.monthly_token_budget then
      update public.agent_jobs set next_attempt_at = now() + interval '60 minutes', error = 'budget mensuel de jetons atteint' where id = j.id;
      insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, j.id, 'warn', 'budget mensuel de jetons atteint : générations suspendues');
      return jsonb_build_object('ok', false, 'reason', 'budget');
    end if;
  end if;

  update public.agent_jobs set status = 'running', attempts = attempts + 1, started_at = now(), locked_until = now() + interval '6 minutes', error = null where id = j.id;
  insert into public.agent_usage (agent_id, job_id, kind) values (a.id, j.id, 'attempt');
  select username into prof from public.profiles where id = a.user_id;

  return jsonb_build_object(
    'ok', true,
    'job', jsonb_build_object('id', j.id, 'attempts', j.attempts + 1, 'manual', j.manual),
    'agent', to_jsonb(a) - 'created_by',
    'name', prof.username,
    'local_date', (now() at time zone a.timezone)::date,
    'recent_titles', coalesce((select jsonb_agg(t) from (select title t from public.quizzes where creator_id = a.user_id order by created_at desc limit 60) s), '[]'),
    'recent_questions', coalesce((select jsonb_agg(t) from (
        select qq.text t from public.quiz_questions qq join public.quizzes z on z.id = qq.quiz_id
        where z.creator_id = a.user_id order by z.created_at desc, qq.position limit 250) s), '[]'),
    'other_titles', coalesce((select jsonb_agg(t) from (
        select title t from public.quizzes where creator_id in (select user_id from public.ai_agents where id <> a.id)
        and created_at > now() - interval '7 days' order by created_at desc limit 60) s), '[]'),
    'other_questions', coalesce((select jsonb_agg(t) from (
        select qq.text t from public.quiz_questions qq join public.quizzes z on z.id = qq.quiz_id
        where z.creator_id in (select user_id from public.ai_agents where id <> a.id) and z.created_at > now() - interval '7 days'
        order by z.created_at desc limit 250) s), '[]')
  );
end $$;

-- ============ Échec d'une tâche (nouvel essai espacé, ou échec définitif) ============
create or replace function public.agent_job_fail(p_job uuid, p_error text, p_retryable boolean) returns void
language plpgsql security definer set search_path = public as $$
declare j public.agent_jobs; m int; retry boolean;
begin
  select * into j from public.agent_jobs where id = p_job for update;
  if not found or j.status <> 'running' then return; end if;
  select max_attempts into m from public.ai_agents where id = j.agent_id;
  retry := p_retryable and j.attempts < m;
  if retry then
    update public.agent_jobs set status = 'pending', locked_until = null, error = left(p_error, 300),
      next_attempt_at = now() + case j.attempts when 1 then interval '3 minutes' when 2 then interval '10 minutes' else interval '30 minutes' end
    where id = p_job;
  else
    update public.agent_jobs set status = 'failed', locked_until = null, error = left(p_error, 300), finished_at = now() where id = p_job;
  end if;
  insert into public.agent_logs (agent_id, job_id, level, message)
  values (j.agent_id, p_job, case when retry then 'warn' else 'error' end,
          (case when retry then 'tentative ' || j.attempts || ' échouée, nouvel essai prévu : ' else 'échec définitif : ' end) || left(p_error, 400));
end $$;

-- ============ Publication atomique et idempotente ============
create or replace function public.agent_publish(p_job uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  j public.agent_jobs; a public.ai_agents; qid uuid; qq uuid; aid uuid; corr uuid; q jsonb; n int; i int; k int; m int; cidx int;
  day_start timestamptz; cat text; diff text;
  cats text[] := array['Culture générale','Afrique','Histoire','Géographie','Sciences','Sport','Musique','Cinéma','Religion','Business','Technologie','Divertissement'];
begin
  select * into j from public.agent_jobs where id = p_job for update;
  if not found then raise exception 'tâche introuvable'; end if;
  if j.status = 'done' and j.quiz_id is not null then return j.quiz_id; end if;      -- déjà publié : jamais deux fois
  if j.status <> 'running' then raise exception 'tâche non active'; end if;
  select * into a from public.ai_agents where id = j.agent_id;
  if a.status <> 'active' then raise exception 'agent suspendu'; end if;

  day_start := (((now() at time zone a.timezone)::date)::timestamp) at time zone a.timezone;
  select count(*) into k from public.agent_jobs where agent_id = a.id and status = 'done' and finished_at >= day_start;
  if k >= a.quizzes_per_day then raise exception 'objectif du jour atteint'; end if;

  n := coalesce(jsonb_array_length(p->'questions'), 0);
  if n <> a.questions_per_quiz then raise exception 'quiz incomplet : % question(s) au lieu de %', n, a.questions_per_quiz; end if;
  cat := case when (p->>'category') = any (cats) then p->>'category' else 'Culture générale' end;
  diff := case when (p->>'difficulty') in ('facile','moyen','difficile') then p->>'difficulty' else 'moyen' end;

  insert into public.quizzes (creator_id, title, description, category, difficulty, timed)
  values (a.user_id, left(btrim(p->>'title'), 120), left(btrim(coalesce(p->>'description', '')), 500), cat, diff::public.quiz_difficulty, false)
  returning id into qid;

  for i in 0 .. n - 1 loop
    q := p->'questions'->i;
    m := coalesce(jsonb_array_length(q->'answers'), 0);
    cidx := (q->>'correct')::int;
    if m < 2 or m > a.choices_per_question or cidx < 0 or cidx >= m then raise exception 'question % invalide', i + 1; end if;
    insert into public.quiz_questions (quiz_id, position, text, explanation)
    values (qid, i + 1, left(btrim(q->>'text'), 500), case when a.explanations then nullif(left(btrim(coalesce(q->>'explanation', '')), 500), '') end)
    returning id into qq;
    corr := null;
    for k in 0 .. m - 1 loop
      insert into public.quiz_answers (question_id, position, text) values (qq, k + 1, left(btrim(q->'answers'->>k), 200)) returning id into aid;
      if k = cidx then corr := aid; end if;
    end loop;
    insert into public.quiz_answer_keys (question_id, answer_id) values (qq, corr);
  end loop;

  update public.quizzes set status = 'published', published_at = now(), question_count = n where id = qid;
  update public.agent_jobs set status = 'done', quiz_id = qid, topic = left(coalesce(p->>'topic', p->>'title'), 200), finished_at = now(), locked_until = null, error = null where id = p_job;
  insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, p_job, 'info', 'quiz publié : ' || left(p->>'title', 120));
  return qid;
end $$;

-- ============ Création d'un agent (appelée par la fonction serveur, jamais par le navigateur) ============
create or replace function public.agent_create(p_user uuid, p jsonb, p_actor uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.admins where user_id = p_actor) then raise exception 'réservé aux administrateurs' using errcode = '42501'; end if;
  if (select count(*) from public.ai_agents where status <> 'retired') >= 30 then raise exception 'maximum 30 agents actifs'; end if;
  if nullif(btrim(coalesce(p->>'specialty', '')), '') is null then raise exception 'la spécialité est obligatoire'; end if;
  update public.profiles set is_agent = true where id = p_user;
  insert into public.ai_agents (user_id, specialty, created_by) values (p_user, btrim(p->>'specialty'), p_actor) returning ai_agents.id into v_id;
  perform public.agent_apply(v_id, p);
  insert into public.agent_logs (agent_id, level, message) values (v_id, 'info', 'agent créé');
  return v_id;
end $$;

-- ============ RPC administrateur ============
create or replace function public.admin_agent_update(p_agent uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  if (select status from public.ai_agents where id = p_agent) = 'retired' then raise exception 'agent archivé'; end if;
  perform public.agent_apply(p_agent, p);
  insert into public.agent_logs (agent_id, level, message) values (p_agent, 'info', 'paramètres modifiés');
end $$;

create or replace function public.admin_agent_set_status(p_agent uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  if p_status not in ('active','paused') then raise exception 'statut invalide'; end if;
  if (select status from public.ai_agents where id = p_agent) = 'retired' then raise exception 'agent archivé'; end if;
  update public.ai_agents set status = p_status, updated_at = now() where id = p_agent;
  perform public.agent_plan(p_agent, true);   -- suspendu : annule les créneaux à venir ; réactivé : les replanifie
  insert into public.agent_logs (agent_id, level, message) values (p_agent, 'info', case p_status when 'paused' then 'agent suspendu' else 'agent réactivé' end);
end $$;

-- « Suppression » : l'agent est archivé. Son profil, ses quiz, les parties jouées et les statistiques sont conservés.
create or replace function public.admin_agent_retire(p_agent uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update public.ai_agents set status = 'retired', updated_at = now() where id = p_agent;
  update public.agent_jobs set status = 'cancelled', error = 'agent archivé', finished_at = now() where agent_id = p_agent and status in ('pending','running');
  insert into public.agent_logs (agent_id, level, message) values (p_agent, 'info', 'agent archivé (profil et quiz conservés)');
end $$;

create or replace function public.admin_agent_run_now(p_agent uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.ai_agents; g public.agent_global; day_start timestamptz; day_end timestamptz; done_n int; j uuid; d date;
begin
  perform public.assert_admin();
  select * into a from public.ai_agents where id = p_agent;
  select * into g from public.agent_global where id = 1;
  if not found or a.status <> 'active' then raise exception 'l''agent doit être actif'; end if;
  if not g.enabled then raise exception 'les agents sont suspendus globalement'; end if;
  d := (now() at time zone a.timezone)::date;
  day_start := (d::timestamp) at time zone a.timezone;
  day_end := ((d + 1)::timestamp) at time zone a.timezone;
  select count(*) into done_n from public.agent_jobs where agent_id = p_agent and status in ('done','running') and coalesce(finished_at, started_at) >= day_start;
  if done_n >= a.quizzes_per_day then raise exception 'l''objectif du jour est déjà atteint'; end if;
  select id into j from public.agent_jobs where agent_id = p_agent and status = 'pending' and scheduled_for >= day_start and scheduled_for < day_end order by scheduled_for limit 1 for update;
  if j is not null then
    update public.agent_jobs set scheduled_for = now(), next_attempt_at = null where id = j;       -- avance le prochain créneau
  else
    insert into public.agent_jobs (agent_id, slot_key, scheduled_for, manual)
    values (p_agent, d::text || '!' || substr(gen_random_uuid()::text, 1, 8), now(), true) returning id into j;
  end if;
  insert into public.agent_logs (agent_id, job_id, level, message) values (p_agent, j, 'info', 'génération déclenchée manuellement');
  perform public.agent_dispatch_job(j);
  return j;
end $$;

create or replace function public.admin_job_retry(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
declare j public.agent_jobs; a public.ai_agents; day_start timestamptz; n int;
begin
  perform public.assert_admin();
  select * into j from public.agent_jobs where id = p_job for update;
  if not found or j.status not in ('failed','skipped','cancelled') then raise exception 'cette tâche ne peut pas être relancée'; end if;
  select * into a from public.ai_agents where id = j.agent_id;
  if a.status <> 'active' then raise exception 'l''agent doit être actif'; end if;
  day_start := (((now() at time zone a.timezone)::date)::timestamp) at time zone a.timezone;
  if j.scheduled_for < day_start then raise exception 'ce créneau appartient à un jour passé'; end if;
  select count(*) into n from public.agent_jobs where agent_id = a.id and status in ('done','running','pending') and scheduled_for >= day_start;
  if n >= a.quizzes_per_day then raise exception 'l''objectif du jour est déjà couvert'; end if;
  update public.agent_jobs set status = 'pending', attempts = 0, error = null, finished_at = null, locked_until = null, scheduled_for = now(), next_attempt_at = null where id = p_job;
  insert into public.agent_logs (agent_id, job_id, level, message) values (a.id, p_job, 'info', 'nouvel essai demandé par l''administrateur');
  perform public.agent_dispatch_job(p_job);
end $$;

create or replace function public.admin_job_cancel(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update public.agent_jobs set status = 'cancelled', error = 'annulée par l''administrateur', finished_at = now() where id = p_job and status = 'pending';
end $$;

create or replace function public.admin_agents_overview(p_include_retired boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from (
    select a.id, a.user_id, a.status, a.specialty, a.quizzes_per_day, a.questions_per_quiz, a.schedule_mode, a.timezone, a.created_at,
           p.username as name, p.avatar_url, p.qb_id,
           (select count(*) from public.quizzes z where z.creator_id = a.user_id and z.status = 'published'
              and z.published_at >= (((now() at time zone a.timezone)::date)::timestamp) at time zone a.timezone) as published_today,
           (select count(*) from public.agent_jobs j where j.agent_id = a.id and j.status in ('pending','running')) as pending,
           (select count(*) from public.agent_jobs j where j.agent_id = a.id and j.status = 'failed'
              and j.finished_at > now() - interval '24 hours') as failed_24h,
           (select min(j.scheduled_for) from public.agent_jobs j where j.agent_id = a.id and j.status = 'pending') as next_at
    from public.ai_agents a join public.profiles p on p.id = a.user_id
    where p_include_retired or a.status <> 'retired') r), '[]'::jsonb);
end $$;

create or replace function public.admin_agent_stats(p_agent uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.ai_agents; r jsonb;
begin
  perform public.assert_admin();
  select * into a from public.ai_agents where id = p_agent;
  if not found then raise exception 'agent introuvable'; end if;
  select jsonb_build_object(
    'quizzes_total', count(*) filter (where z.status = 'published'),
    'quizzes_today', count(*) filter (where z.status = 'published' and z.published_at >= (((now() at time zone a.timezone)::date)::timestamp) at time zone a.timezone),
    'questions_total', coalesce(sum(z.question_count) filter (where z.status = 'published'), 0),
    'plays', coalesce(sum(z.play_count), 0),
    'likes', coalesce(sum(z.like_count), 0),
    'comments', coalesce(sum(z.comment_count), 0),
    'last_published_at', max(z.published_at)
  ) into r from public.quizzes z where z.creator_id = a.user_id;
  return r || jsonb_build_object(
    'followers', (select count(*) from public.follows where following_id = a.user_id),
    'pending', (select count(*) from public.agent_jobs where agent_id = p_agent and status in ('pending','running')),
    'failed_total', (select count(*) from public.agent_jobs where agent_id = p_agent and status = 'failed'),
    'next_at', (select min(scheduled_for) from public.agent_jobs where agent_id = p_agent and status = 'pending'),
    'tokens_month', (select coalesce(sum(tokens_in + tokens_out), 0) from public.agent_usage where agent_id = p_agent and at >= date_trunc('month', now())),
    'attempts_24h', (select count(*) from public.agent_usage where agent_id = p_agent and kind = 'attempt' and at > now() - interval '24 hours'),
    'agent', to_jsonb(a) - 'created_by',
    'profile', (select to_jsonb(p) from (select username as name, avatar_url, qb_id, bio from public.profiles where id = a.user_id) p)
  );
end $$;

create or replace function public.admin_agents_global() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g public.agent_global;
begin
  perform public.assert_admin();
  select * into g from public.agent_global where id = 1;
  return jsonb_build_object(
    'enabled', g.enabled, 'daily_attempt_cap', g.daily_attempt_cap, 'monthly_token_budget', g.monthly_token_budget,
    'attempts_24h', (select count(*) from public.agent_usage where kind = 'attempt' and at > now() - interval '24 hours'),
    'tokens_today', (select coalesce(sum(tokens_in + tokens_out), 0) from public.agent_usage where at >= date_trunc('day', now())),
    'tokens_month', (select coalesce(sum(tokens_in + tokens_out), 0) from public.agent_usage where at >= date_trunc('month', now())),
    'calls_month', (select count(*) from public.agent_usage where kind <> 'attempt' and at >= date_trunc('month', now())),
    'day_of_month', extract(day from now())::int,
    'days_in_month', extract(day from (date_trunc('month', now()) + interval '1 month - 1 day'))::int
  );
end $$;

create or replace function public.admin_agents_set_global(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update public.agent_global set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    daily_attempt_cap = coalesce((p->>'daily_attempt_cap')::int, daily_attempt_cap),
    monthly_token_budget = case when p ? 'monthly_token_budget' then (p->>'monthly_token_budget')::bigint else monthly_token_budget end,
    updated_at = now()
  where id = 1;
  insert into public.agent_logs (level, message) values ('info', 'réglages globaux des agents modifiés');
end $$;

-- ============ Droits d'exécution ============
-- Fonctions internes : réservées au serveur (service_role) ou à la base elle-même.
revoke all on function public.get_agent_secret(), public.agent_apply(uuid, jsonb), public.agent_plan(uuid, boolean),
  public.agent_dispatch_job(uuid), public.agent_tick(), public.agent_prune(), public.agent_claim_job(uuid),
  public.agent_job_fail(uuid, text, boolean), public.agent_publish(uuid, jsonb), public.agent_create(uuid, jsonb, uuid), public.assert_admin()
  from public, anon, authenticated;
grant execute on function public.get_agent_secret(), public.agent_claim_job(uuid), public.agent_job_fail(uuid, text, boolean),
  public.agent_publish(uuid, jsonb), public.agent_create(uuid, jsonb, uuid) to service_role;
-- RPC administrateur : exécutables par les comptes connectés, mais chacune vérifie is_admin().
revoke all on function public.admin_agent_update(uuid, jsonb), public.admin_agent_set_status(uuid, text), public.admin_agent_retire(uuid),
  public.admin_agent_run_now(uuid), public.admin_job_retry(uuid), public.admin_job_cancel(uuid), public.admin_agents_overview(boolean),
  public.admin_agent_stats(uuid), public.admin_agents_global(), public.admin_agents_set_global(jsonb) from public, anon;
grant execute on function public.admin_agent_update(uuid, jsonb), public.admin_agent_set_status(uuid, text), public.admin_agent_retire(uuid),
  public.admin_agent_run_now(uuid), public.admin_job_retry(uuid), public.admin_job_cancel(uuid), public.admin_agents_overview(boolean),
  public.admin_agent_stats(uuid), public.admin_agents_global(), public.admin_agents_set_global(jsonb) to authenticated;

-- ============ Planification (toutes les minutes) ============
select cron.schedule('agent-tick', '* * * * *', $$select public.agent_tick()$$);
select cron.schedule('agent-prune', '17 3 * * *', $$select public.agent_prune()$$);
