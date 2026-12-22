-- QuizzBook — migration 0022 : conformité (documents, consentements, droits des personnes, modération, incidents).
-- Ajouts uniquement : aucune donnée existante n'est supprimée ni modifiée.

create table public.legal_settings (
  id int primary key default 1 check (id = 1),
  publisher_name text not null default '', publisher_address text not null default '', contact_email text not null default '',
  publication_director text not null default '', controller_name text not null default '', registration text not null default '',
  authority_receipt text not null default '', updated_at timestamptz not null default now()
);
insert into public.legal_settings (id) values (1);

-- La version 1 des documents est livrée avec l'application ; cette table reçoit les versions suivantes.
create table public.legal_documents (
  slug text not null check (slug in ('confidentialite','conditions','charte','cookies','ia','mentions')),
  version int not null check (version >= 2),
  body text not null check (char_length(body) between 100 and 60000),
  published_at timestamptz not null default now(),
  published_by uuid references auth.users(id) on delete set null,
  primary key (slug, version)
);

create table public.consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version int not null, privacy_version int not null,
  adult_declared boolean not null check (adult_declared),
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version, privacy_version)
);

create table public.privacy_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  analytics boolean not null default false,
  social_notifications boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null check (char_length(email) between 5 and 200),
  kind text not null check (kind in ('access','copy','rectify','delete','other')),
  message text not null default '' check (char_length(message) <= 2000),
  status text not null default 'open' check (status in ('open','in_progress','done','rejected')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  handled_at timestamptz, handled_by uuid references auth.users(id) on delete set null
);

create table public.account_deletions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  files int not null default 0,
  by_admin boolean not null default false
);

create table public.security_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 200),
  description text not null default '', measures text not null default '',
  severity text not null default 'moyenne' check (severity in ('faible','moyenne','elevee')),
  status text not null default 'ouvert' check (status in ('ouvert','maitrise','clos')),
  detected_at timestamptz not null default now(),
  authority_notified_at timestamptz, users_notified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null
);

alter table public.quizzes add column if not exists moderated boolean not null default false;

alter table public.legal_settings enable row level security;
alter table public.legal_documents enable row level security;
alter table public.consents enable row level security;
alter table public.privacy_prefs enable row level security;
alter table public.data_requests enable row level security;
alter table public.account_deletions enable row level security;
alter table public.security_incidents enable row level security;
revoke all on public.legal_settings, public.legal_documents, public.consents, public.privacy_prefs, public.data_requests, public.account_deletions, public.security_incidents from anon, authenticated;
grant select on public.legal_settings, public.legal_documents to anon, authenticated;
grant select on public.consents, public.privacy_prefs, public.data_requests, public.account_deletions, public.security_incidents to authenticated;
create policy ls_read on public.legal_settings for select to anon, authenticated using (true);
create policy ld_read on public.legal_documents for select to anon, authenticated using (true);
create policy consents_read on public.consents for select to authenticated using (user_id = auth.uid());
create policy prefs_read on public.privacy_prefs for select to authenticated using (user_id = auth.uid());
create policy dr_read on public.data_requests for select to authenticated using (user_id = auth.uid());
create policy del_read on public.account_deletions for select to authenticated using (public.is_admin());
create policy inc_read on public.security_incidents for select to authenticated using (public.is_admin());

-- ---------- utilisateurs ----------
create function public.legal_version(p_slug text) returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(version), 1) from legal_documents where slug = p_slug
$$;

create function public.consent_needed() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not exists (select 1 from consents where user_id = auth.uid()
    and terms_version = public.legal_version('conditions') and privacy_version = public.legal_version('confidentialite'))
$$;

create function public.accept_legal(p_adult boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if p_adult is not true then raise exception 'QuizzBook est réservé aux personnes de 18 ans ou plus'; end if;
  insert into consents (user_id, terms_version, privacy_version, adult_declared)
  values (auth.uid(), public.legal_version('conditions'), public.legal_version('confidentialite'), true) on conflict do nothing;
end $$;

create function public.set_privacy_prefs(p_analytics boolean, p_social boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  insert into privacy_prefs (user_id, analytics, social_notifications) values (auth.uid(), coalesce(p_analytics, false), coalesce(p_social, true))
  on conflict (user_id) do update set analytics = excluded.analytics, social_notifications = excluded.social_notifications, updated_at = now();
  if p_analytics is not true then
    update app_visits set user_id = null where user_id = auth.uid();
    update pwa_installs set user_id = null where user_id = auth.uid();
  end if;
end $$;

-- Demande relative aux données : ouverte aussi aux visiteurs (page publique de suppression de compte).
create function public.submit_data_request(p_email text, p_kind text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare mail text := lower(btrim(coalesce(p_email, '')));
begin
  if auth.uid() is not null then select email into mail from auth.users where id = auth.uid(); end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'adresse e-mail invalide'; end if;
  if (select count(*) from data_requests where email = mail and created_at > now() - interval '1 day') >= 3
     or (select count(*) from data_requests where created_at > now() - interval '1 day') >= 200 then
    raise exception 'trop de demandes, réessaie demain';
  end if;
  insert into data_requests (user_id, email, kind, message) values (auth.uid(), mail, p_kind, left(btrim(coalesce(p_message, '')), 2000));
end $$;

-- Copie des données de la personne connectée (droit d'accès et portabilité).
create function public.export_my_data() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r jsonb;
begin
  if u is null then raise exception 'non authentifié'; end if;
  r := jsonb_build_object(
    'exporte_le', now(),
    'compte', (select jsonb_build_object('email', email, 'cree_le', created_at, 'derniere_connexion', last_sign_in_at, 'metadonnees', raw_user_meta_data) from auth.users where id = u),
    'profil', (select to_jsonb(p) from profiles p where id = u),
    'quiz', (select coalesce(jsonb_agg(to_jsonb(q) || jsonb_build_object('questions', (select jsonb_agg(jsonb_build_object('question', x.text, 'explication', x.explanation, 'propositions', (select jsonb_agg(a.text order by a.position) from quiz_answers a where a.question_id = x.id)) order by x.position) from quiz_questions x where x.quiz_id = q.id))), '[]') from quizzes q where q.creator_id = u),
    'parties_jouees', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from quiz_attempts t where t.user_id = u),
    'records', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from personal_records t where t.user_id = u),
    'commentaires', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from comments t where t.user_id = u),
    'jaime', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from likes t where t.user_id = u),
    'abonnements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from follows t where t.follower_id = u),
    'blocages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from blocks t where t.blocker_id = u),
    'defis_crees', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from challenges t where t.creator_id = u),
    'resultats_de_defis', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from challenge_results t where t.user_id = u),
    'messages_envoyes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from messages t where t.sender_id = u),
    'discussions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from conversation_members t where t.user_id = u),
    'statuts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from statuses t where t.user_id = u),
    'notifications', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from notifications t where t.user_id = u),
    'generations_ia', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from ai_generations t where t.user_id = u),
    'signalements_envoyes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from reports t where t.reporter_id = u),
    'consentements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from consents t where t.user_id = u),
    'preferences', (select to_jsonb(t) from privacy_prefs t where t.user_id = u),
    'demandes', (select coalesce(jsonb_agg(to_jsonb(t) - 'note' - 'handled_by'), '[]') from data_requests t where t.user_id = u),
    'fichiers', (select coalesce(jsonb_agg(jsonb_build_object('espace', bucket_id, 'chemin', name, 'envoye_le', created_at)), '[]') from storage.objects where owner_id = u::text)
  );
  return r;
end $$;

-- Fichiers à effacer avec un compte (réservé au serveur).
create function public.user_files(p_user uuid) returns table (bucket text, path text) language sql stable security definer set search_path = public as $$
  select bucket_id, name from storage.objects
  where (bucket_id in ('avatars','statuses','quiz-backgrounds') and (split_part(name, '/', 1) = p_user::text or owner_id = p_user::text))
     or (bucket_id = 'voice' and owner_id = p_user::text)
$$;

-- Mesure d'audience : le compte n'est associé à une visite qu'avec l'accord de la personne.
create or replace function public.track_visit(p_visitor uuid, p_standalone boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare who uuid := (select user_id from privacy_prefs where user_id = auth.uid() and analytics);
begin
  if p_visitor is null then return; end if;
  insert into app_visits (visitor, user_id, standalone) values (p_visitor, who, coalesce(p_standalone, false))
  on conflict (day, visitor) do update set user_id = coalesce(app_visits.user_id, excluded.user_id), standalone = app_visits.standalone or excluded.standalone;
  if p_standalone then
    insert into pwa_installs (visitor, user_id, source) values (p_visitor, who, 'standalone') on conflict (visitor) do nothing;
  end if;
exception when others then null;
end $$;

-- Préférence de notifications : les alertes sociales désactivées ne sont pas créées.
create function public.filter_social_notification() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type::text ~* '(like|follow|comment)' and exists (select 1 from privacy_prefs where user_id = new.user_id and not social_notifications) then return null; end if;
  return new;
end $$;
create trigger trg_notification_prefs before insert on public.notifications for each row execute function public.filter_social_notification();

-- Un quiz retiré par la modération ne peut pas être republié.
create function public.block_moderated_quiz() returns trigger language plpgsql as $$
begin
  if old.moderated and new.status = 'published' then raise exception 'ce quiz a été retiré par la modération'; end if;
  return new;
end $$;
create trigger trg_block_moderated before update of status on public.quizzes for each row execute function public.block_moderated_quiz();

-- ---------- administration (chaque consultation de données personnelles est journalisée) ----------
create function public.admin_log(p_action text, p_target text, p_detail jsonb default null) returns void language sql security definer set search_path = public as $$
  insert into admin_audit_log (actor, action, target, detail) values (auth.uid(), p_action, p_target, p_detail)
$$;

create function public.admin_compliance() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  perform public.admin_log('consultation', 'conformité');
  return jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at desc), '[]') from (select * from data_requests order by created_at desc limit 100) d),
    'reports', (select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]') from (
        select to_jsonb(r) - 'reporter_id' || jsonb_build_object('preview', left(case r.target_type
          when 'quiz' then (select title from quizzes where id = r.target_id)
          when 'user' then (select username from profiles where id = r.target_id)
          when 'comment' then (select body from comments where id = r.target_id)
          when 'status' then (select coalesce(body, kind::text) from statuses where id = r.target_id)
          when 'message' then (select coalesce(body, kind::text) from messages where id = r.target_id) end, 300)) x
        from (select * from reports order by (status = 'open') desc, created_at desc limit 100) r) s),
    'consents', jsonb_build_object(
      'accounts', (select count(*) from profiles where not is_agent),
      'accepted', (select count(distinct user_id) from consents where terms_version = public.legal_version('conditions') and privacy_version = public.legal_version('confidentialite')),
      'analytics', (select count(*) from privacy_prefs where analytics)),
    'deletions', (select count(*) from account_deletions),
    'incidents', (select coalesce(jsonb_agg(to_jsonb(i) order by i.detected_at desc), '[]') from security_incidents i),
    'log', (select coalesce(jsonb_agg(to_jsonb(l) order by l.at desc), '[]') from (select at, action, target from admin_audit_log order by at desc limit 50) l)
  );
end $$;

create function public.admin_update_request(p_id uuid, p_status text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update data_requests set status = p_status, note = coalesce(p_note, note), handled_at = now(), handled_by = auth.uid() where id = p_id;
  perform public.admin_log('demande ' || p_status, p_id::text);
end $$;

-- Signalement : « rejeter » ou « retirer le contenu ». Seul le message signalé est concerné, jamais la discussion.
create function public.admin_handle_report(p_id uuid, p_remove boolean) returns void language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform public.assert_admin();
  select * into r from reports where id = p_id;
  if not found then raise exception 'signalement introuvable'; end if;
  if p_remove then
    if r.target_type = 'quiz' then update quizzes set status = 'draft', moderated = true where id = r.target_id;
    elsif r.target_type = 'comment' then delete from comments where id = r.target_id;
    elsif r.target_type = 'status' then update statuses set expires_at = now(), visibility = visibility where id = r.target_id;
    elsif r.target_type = 'message' then update messages set deleted_at = now(), body = null, media_path = null where id = r.target_id;
    elsif r.target_type = 'user' then raise exception 'pour un profil, utilise « Suspendre le compte »';
    end if;
  end if;
  update reports set status = case when p_remove then 'reviewed' else 'dismissed' end where id = p_id;
  perform public.admin_log(case when p_remove then 'contenu retiré' else 'signalement rejeté' end, r.target_type || ' ' || r.target_id);
end $$;

create function public.admin_publish_document(p_slug text, p_body text) returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  perform public.assert_admin();
  v := public.legal_version(p_slug) + 1;
  insert into legal_documents (slug, version, body, published_by) values (p_slug, v, p_body, auth.uid());
  perform public.admin_log('document publié', p_slug || ' v' || v);
  return v;
end $$;

create function public.admin_save_legal_settings(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  update legal_settings set
    publisher_name = left(coalesce(p->>'publisher_name', publisher_name), 200), publisher_address = left(coalesce(p->>'publisher_address', publisher_address), 300),
    contact_email = left(coalesce(p->>'contact_email', contact_email), 200), publication_director = left(coalesce(p->>'publication_director', publication_director), 200),
    controller_name = left(coalesce(p->>'controller_name', controller_name), 200), registration = left(coalesce(p->>'registration', registration), 200),
    authority_receipt = left(coalesce(p->>'authority_receipt', authority_receipt), 200), updated_at = now() where id = 1;
  perform public.admin_log('coordonnées modifiées', 'legal_settings');
end $$;

create function public.admin_save_incident(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  if p->>'id' is null then
    insert into security_incidents (title, description, severity, created_by) values (p->>'title', coalesce(p->>'description', ''), coalesce(p->>'severity', 'moyenne'), auth.uid());
  else
    update security_incidents set status = coalesce(p->>'status', status), measures = coalesce(p->>'measures', measures),
      authority_notified_at = case when (p->>'authority_notified')::boolean then coalesce(authority_notified_at, now()) else authority_notified_at end,
      users_notified_at = case when (p->>'users_notified')::boolean then coalesce(users_notified_at, now()) else users_notified_at end
    where id = (p->>'id')::uuid;
  end if;
  perform public.admin_log('incident enregistré', coalesce(p->>'id', p->>'title'));
end $$;

-- Droits d'exécution
do $$
declare f record;
begin
  for f in select oid::regprocedure s, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in
    ('legal_version','consent_needed','accept_legal','set_privacy_prefs','submit_data_request','export_my_data','user_files','filter_social_notification',
     'block_moderated_quiz','admin_log','admin_compliance','admin_update_request','admin_handle_report','admin_publish_document','admin_save_legal_settings','admin_save_incident')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.proname = 'user_files' then execute format('grant execute on function %s to service_role', f.s);
    elsif f.proname not in ('filter_social_notification','block_moderated_quiz','admin_log') then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.proname in ('submit_data_request','legal_version') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;

-- Durée de conservation des mesures d'audience : 13 mois.
select cron.schedule('privacy-prune', '40 3 * * *', $$delete from public.app_visits where created_at < now() - interval '13 months'; delete from public.data_requests where status in ('done','rejected') and created_at < now() - interval '3 years';$$);
