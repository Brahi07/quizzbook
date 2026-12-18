-- 0008 : messagerie (privé + groupes), vocal, accusés, blocages, temps réel
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct','group')),
  title text check (title is null or char_length(title) between 1 and 60),
  direct_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_message_preview text
);
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  last_delivered_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('text','voice','quiz','challenge')),
  body text check (body is null or char_length(body) <= 4000),
  media_path text,
  duration_ms int check (duration_ms is null or duration_ms between 0 and 125000),
  quiz_id uuid references public.quizzes(id) on delete set null,
  challenge_id uuid references public.challenges(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at desc);
create index if not exists members_user_idx on public.conversation_members (user_id);

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
revoke all on public.conversations, public.conversation_members, public.messages from anon;
revoke insert, update, delete on public.conversations, public.conversation_members, public.messages from authenticated;

create or replace function public.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members where conversation_id = cid and user_id = auth.uid());
$$;
create or replace function public.is_conv_admin(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members where conversation_id = cid and user_id = auth.uid() and role = 'admin');
$$;
-- utilisé par le stockage : le premier dossier du chemin est l'id de la conversation
create or replace function public.storage_is_member(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare cid uuid;
begin
  begin cid := ((storage.foldername(p_name))[1])::uuid; exception when others then return false; end;
  return public.is_member(cid);
end $$;
revoke execute on function public.is_member(uuid), public.is_conv_admin(uuid), public.storage_is_member(text) from public, anon;
grant execute on function public.is_member(uuid), public.is_conv_admin(uuid), public.storage_is_member(text) to authenticated;

create policy conv_read on public.conversations for select to authenticated using (public.is_member(id));
create policy members_read on public.conversation_members for select to authenticated using (public.is_member(conversation_id));
create policy messages_read on public.messages for select to authenticated using (public.is_member(conversation_id));

-- Messages vocaux : bucket privé, accessible aux membres de la conversation
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 5242880, array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/aac','audio/x-m4a','audio/wav'])
on conflict (id) do update set public = false, file_size_limit = 5242880;
drop policy if exists voice_insert on storage.objects;
drop policy if exists voice_read on storage.objects;
create policy voice_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and public.storage_is_member(name) and owner = auth.uid());
create policy voice_read on storage.objects for select to authenticated
  using (bucket_id = 'voice' and public.storage_is_member(name));

create or replace function public.start_direct_chat(p_other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare k text; cid uuid;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if p_other = auth.uid() then raise exception 'tu ne peux pas discuter avec toi-même'; end if;
  if not exists (select 1 from profiles where id = p_other) then raise exception 'utilisateur introuvable'; end if;
  if public.is_blocked_between(auth.uid(), p_other) then raise exception 'conversation impossible'; end if;
  k := least(auth.uid()::text, p_other::text) || '_' || greatest(auth.uid()::text, p_other::text);
  select id into cid from conversations where direct_key = k;
  if cid is null then
    insert into conversations (kind, direct_key, created_by) values ('direct', k, auth.uid())
      on conflict (direct_key) do nothing returning id into cid;
    if cid is null then select id into cid from conversations where direct_key = k; end if;
    insert into conversation_members (conversation_id, user_id, role) values (cid, auth.uid(), 'member'), (cid, p_other, 'member') on conflict do nothing;
  end if;
  return cid;
end $$;

create or replace function public.create_group(p_title text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; u uuid; n int := 0;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if char_length(btrim(coalesce(p_title,''))) not between 1 and 60 then raise exception 'nom du groupe : 1 à 60 caractères'; end if;
  if coalesce(array_length(p_members,1),0) > 49 then raise exception '50 membres maximum'; end if;
  if (select count(*) from conversations where created_by = auth.uid() and kind = 'group' and created_at > now() - interval '1 day') >= 20 then
    raise exception 'limite de création de groupes atteinte'; end if;
  insert into conversations (kind, title, created_by) values ('group', btrim(p_title), auth.uid()) returning id into cid;
  insert into conversation_members (conversation_id, user_id, role) values (cid, auth.uid(), 'admin');
  foreach u in array coalesce(p_members,'{}') loop
    continue when u = auth.uid() or public.is_blocked_between(auth.uid(), u) or not exists (select 1 from profiles where id = u);
    insert into conversation_members (conversation_id, user_id) values (cid, u) on conflict do nothing;
  end loop;
  return cid;
end $$;

create or replace function public.add_group_members(p_conv uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  if not public.is_conv_admin(p_conv) or not exists (select 1 from conversations where id = p_conv and kind = 'group') then raise exception 'réservé aux admins du groupe'; end if;
  if (select count(*) from conversation_members where conversation_id = p_conv) + coalesce(array_length(p_users,1),0) > 50 then raise exception '50 membres maximum'; end if;
  foreach u in array coalesce(p_users,'{}') loop
    continue when public.is_blocked_between(auth.uid(), u) or not exists (select 1 from profiles where id = u);
    insert into conversation_members (conversation_id, user_id) values (p_conv, u) on conflict do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.remove_group_member(p_conv uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  if p_user = auth.uid() then raise exception 'utilise « Quitter le groupe »'; end if;
  delete from conversation_members where conversation_id = p_conv and user_id = p_user
    and exists (select 1 from conversations where id = p_conv and kind = 'group');
end $$;

create or replace function public.set_member_role(p_conv uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_role not in ('admin','member') then raise exception 'rôle invalide'; end if;
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  if p_user = auth.uid() and p_role = 'member' and (select count(*) from conversation_members where conversation_id = p_conv and role = 'admin') <= 1 then
    raise exception 'il faut au moins un admin'; end if;
  update conversation_members set role = p_role where conversation_id = p_conv and user_id = p_user;
end $$;

create or replace function public.rename_group(p_conv uuid, p_title text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  if char_length(btrim(coalesce(p_title,''))) not between 1 and 60 then raise exception 'nom du groupe : 1 à 60 caractères'; end if;
  update conversations set title = btrim(p_title) where id = p_conv and kind = 'group';
end $$;

create or replace function public.leave_conversation(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k text; heir uuid;
begin
  select kind into k from conversations where id = p_conv;
  if k is null or not public.is_member(p_conv) then raise exception 'conversation introuvable'; end if;
  if k = 'direct' then raise exception 'une discussion privée ne se quitte pas : bloque la personne si besoin'; end if;
  delete from conversation_members where conversation_id = p_conv and user_id = auth.uid();
  if not exists (select 1 from conversation_members where conversation_id = p_conv) then
    delete from conversations where id = p_conv;
  elsif not exists (select 1 from conversation_members where conversation_id = p_conv and role = 'admin') then
    select user_id into heir from conversation_members where conversation_id = p_conv order by joined_at limit 1;
    update conversation_members set role = 'admin' where conversation_id = p_conv and user_id = heir;
  end if;
end $$;

create or replace function public.send_message(p_conv uuid, p_kind text, p_body text, p_media_path text, p_duration_ms int, p_quiz uuid, p_challenge uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare mid uuid; k text; other uuid; preview text; body_clean text := nullif(btrim(coalesce(p_body,'')), ''); u uuid;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  if not public.is_member(p_conv) then raise exception 'conversation introuvable'; end if;
  select kind into k from conversations where id = p_conv;
  if k = 'direct' then
    select user_id into other from conversation_members where conversation_id = p_conv and user_id <> auth.uid();
    if other is not null and public.is_blocked_between(auth.uid(), other) then raise exception 'envoi impossible'; end if;
  end if;
  if (select count(*) from messages where sender_id = auth.uid() and created_at > now() - interval '10 seconds') >= 20 then
    raise exception 'tu écris trop vite, patiente un instant'; end if;

  if p_kind = 'text' then
    if body_clean is null then raise exception 'message vide'; end if;
    preview := left(body_clean, 80);
  elsif p_kind = 'voice' then
    if p_media_path is null or p_media_path not like p_conv::text || '/%' then raise exception 'fichier vocal invalide'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'voice' and name = p_media_path and owner = auth.uid()) then raise exception 'fichier vocal introuvable'; end if;
    preview := '🎤 Message vocal';
  elsif p_kind = 'quiz' then
    if not exists (select 1 from quizzes where id = p_quiz and status = 'published') then raise exception 'quiz indisponible'; end if;
    preview := '🧠 Quiz partagé';
  elsif p_kind = 'challenge' then
    if not exists (select 1 from challenges where id = p_challenge) or not public.can_see_challenge(p_challenge) then raise exception 'défi introuvable'; end if;
    preview := '🏆 Défi partagé';
    -- les membres de la conversation reçoivent une invitation au défi s'il est sur invitation
    if exists (select 1 from challenges c where c.id = p_challenge and c.visibility = 'invite'
        and (c.creator_id = auth.uid() or exists (select 1 from challenge_participants p where p.challenge_id = c.id and p.user_id = auth.uid() and p.status = 'accepted'))) then
      for u in select user_id from conversation_members where conversation_id = p_conv and user_id <> auth.uid() loop
        continue when public.is_blocked_between(auth.uid(), u);
        insert into challenge_participants (challenge_id, user_id, status, invited_by) values (p_challenge, u, 'invited', auth.uid()) on conflict do nothing;
      end loop;
    end if;
  else raise exception 'type de message invalide';
  end if;

  insert into messages (conversation_id, sender_id, kind, body, media_path, duration_ms, quiz_id, challenge_id)
  values (p_conv, auth.uid(), p_kind, body_clean, case when p_kind = 'voice' then p_media_path end,
          case when p_kind = 'voice' then p_duration_ms end, case when p_kind = 'quiz' then p_quiz end, case when p_kind = 'challenge' then p_challenge end)
  returning id into mid;
  update conversations set last_message_at = now(), last_message_preview = preview where id = p_conv;
  update conversation_members set last_read_at = now(), last_delivered_at = now() where conversation_id = p_conv and user_id = auth.uid();
  return mid;
end $$;

create or replace function public.delete_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update messages set deleted_at = now(), body = null, media_path = null where id = p_message and sender_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'message introuvable'; end if;
end $$;

create or replace function public.mark_read(p_conv uuid) returns void
language sql security definer set search_path = public as $$
  update conversation_members set last_read_at = now(), last_delivered_at = now() where conversation_id = p_conv and user_id = auth.uid();
$$;
create or replace function public.mark_delivered() returns void
language sql security definer set search_path = public as $$
  update conversation_members set last_delivered_at = now() where user_id = auth.uid() and last_delivered_at < now() - interval '2 seconds';
$$;

create or replace function public.list_conversations() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row order by (row->>'last_message_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'title', c.title, 'last_message_at', c.last_message_at, 'last_message_preview', c.last_message_preview,
      'unread', (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.deleted_at is null and m.created_at > me.last_read_at),
      'member_count', (select count(*) from conversation_members x where x.conversation_id = c.id),
      'other', case when c.kind = 'direct' then (select jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', p.avatar_url)
                   from conversation_members x join profiles p on p.id = x.user_id where x.conversation_id = c.id and x.user_id <> auth.uid() limit 1) end
    ) as row
    from conversations c join conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  ) t;
$$;
create or replace function public.unread_total() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from messages m join conversation_members me on me.conversation_id = m.conversation_id and me.user_id = auth.uid()
  where m.sender_id <> auth.uid() and m.deleted_at is null and m.created_at > me.last_read_at;
$$;

revoke execute on function public.start_direct_chat(uuid), public.create_group(text, uuid[]), public.add_group_members(uuid, uuid[]),
  public.remove_group_member(uuid, uuid), public.set_member_role(uuid, uuid, text), public.rename_group(uuid, text), public.leave_conversation(uuid),
  public.send_message(uuid, text, text, text, int, uuid, uuid), public.delete_message(uuid), public.mark_read(uuid), public.mark_delivered(),
  public.list_conversations(), public.unread_total() from public, anon;
grant execute on function public.start_direct_chat(uuid), public.create_group(text, uuid[]), public.add_group_members(uuid, uuid[]),
  public.remove_group_member(uuid, uuid), public.set_member_role(uuid, uuid, text), public.rename_group(uuid, text), public.leave_conversation(uuid),
  public.send_message(uuid, text, text, text, int, uuid, uuid), public.delete_message(uuid), public.mark_read(uuid), public.mark_delivered(),
  public.list_conversations(), public.unread_total() to authenticated;

alter publication supabase_realtime add table public.messages, public.conversation_members, public.conversations;
