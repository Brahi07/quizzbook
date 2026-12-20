-- 0015 : lien d'invitation, option « seuls les admins ajoutent », photo de groupe (non destructif)

alter table public.conversations add column if not exists avatar_path text;
alter table public.conversations add column if not exists only_admins_add boolean not null default true;

-- Liens d'invitation : aucun accès direct, uniquement via les fonctions ci-dessous
create table if not exists public.group_invites (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  token text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.group_invites enable row level security;
revoke all on public.group_invites from anon, authenticated;

-- Membres retirés par un admin : ils ne peuvent pas revenir avec le lien (sauf si un membre autorisé les rajoute)
create table if not exists public.group_removed (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  removed_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.group_removed enable row level security;
revoke all on public.group_removed from anon, authenticated;

-- Qui peut ajouter des gens / partager le lien : les admins, ou tous les membres si l'option est désactivée
create or replace function public.can_add_members(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversation_members m join conversations c on c.id = m.conversation_id
    where m.conversation_id = cid and m.user_id = auth.uid() and c.kind = 'group'
      and (m.role = 'admin' or not c.only_admins_add));
$$;
revoke all on function public.can_add_members(uuid) from public, anon, authenticated;

create or replace function public.add_group_members(p_conv uuid, p_users uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  if not public.can_add_members(p_conv) then raise exception 'seuls les admins peuvent ajouter des membres'; end if;
  if (select count(*) from conversation_members where conversation_id = p_conv) + coalesce(array_length(p_users,1),0) > 50 then raise exception '50 membres maximum'; end if;
  foreach u in array coalesce(p_users,'{}') loop
    continue when public.is_blocked_between(auth.uid(), u) or not exists (select 1 from profiles where id = u);
    insert into conversation_members (conversation_id, user_id) values (p_conv, u) on conflict do nothing;
    if found then n := n + 1; delete from group_removed where conversation_id = p_conv and user_id = u; end if;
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
  if found then insert into group_removed (conversation_id, user_id) values (p_conv, p_user) on conflict do nothing; end if;
end $$;

-- Réglage du groupe (admins)
create or replace function public.set_group_only_admins_add(p_conv uuid, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  update conversations set only_admins_add = coalesce(p_value, true) where id = p_conv and kind = 'group';
end $$;

-- Photo du groupe (admins) : le fichier doit être dans le dossier du groupe
create or replace function public.set_group_photo(p_conv uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  if p_path is not null and (p_path not like p_conv::text || '/%' or char_length(p_path) > 200 or p_path like '%..%') then raise exception 'photo invalide'; end if;
  update conversations set avatar_path = p_path where id = p_conv and kind = 'group';
end $$;

-- Lien d'invitation
create or replace function public.get_group_invite(p_conv uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.can_add_members(p_conv) then raise exception 'lien réservé aux admins du groupe'; end if;
  select token into t from group_invites where conversation_id = p_conv;
  if t is null then
    t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into group_invites (conversation_id, token, created_by) values (p_conv, t, auth.uid());
  end if;
  return t;
end $$;

create or replace function public.reset_group_invite(p_conv uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_conv_admin(p_conv) then raise exception 'réservé aux admins du groupe'; end if;
  insert into group_invites (conversation_id, token, created_by) values (p_conv, t, auth.uid())
    on conflict (conversation_id) do update set token = excluded.token, created_by = excluded.created_by, created_at = now();
  return t;
end $$;

create or replace function public.group_invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  select jsonb_build_object('title', c.title, 'avatar_path', c.avatar_path,
           'member_count', (select count(*) from conversation_members x where x.conversation_id = c.id),
           'full', (select count(*) from conversation_members x where x.conversation_id = c.id) >= 50,
           'removed', exists (select 1 from group_removed g where g.conversation_id = c.id and g.user_id = auth.uid()),
           'conversation_id', case when exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = auth.uid()) then c.id end)
    into r
  from group_invites i join conversations c on c.id = i.conversation_id
  where i.token = p_token and c.kind = 'group';
  if r is null then raise exception 'lien invalide ou expiré'; end if;
  return r;
end $$;

create or replace function public.join_group_by_link(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'non authentifié'; end if;
  select c.id into cid from group_invites i join conversations c on c.id = i.conversation_id where i.token = p_token and c.kind = 'group';
  if cid is null then raise exception 'lien invalide ou expiré'; end if;
  if exists (select 1 from conversation_members where conversation_id = cid and user_id = auth.uid()) then return cid; end if;
  if exists (select 1 from group_removed where conversation_id = cid and user_id = auth.uid()) then raise exception 'tu as été retiré de ce groupe'; end if;
  if (select count(*) from conversation_members where conversation_id = cid) >= 50 then raise exception 'ce groupe est complet (50 membres)'; end if;
  if (select count(*) from conversation_members where user_id = auth.uid() and joined_at > now() - interval '1 hour') >= 20 then raise exception 'trop d''adhésions récentes, réessaie plus tard'; end if;
  insert into conversation_members (conversation_id, user_id) values (cid, auth.uid());
  return cid;
end $$;

revoke all on function public.set_group_only_admins_add(uuid, boolean), public.set_group_photo(uuid, text), public.get_group_invite(uuid),
  public.reset_group_invite(uuid), public.group_invite_preview(text), public.join_group_by_link(text), public.add_group_members(uuid, uuid[]), public.remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.set_group_only_admins_add(uuid, boolean), public.set_group_photo(uuid, text), public.get_group_invite(uuid),
  public.reset_group_invite(uuid), public.group_invite_preview(text), public.join_group_by_link(text), public.add_group_members(uuid, uuid[]), public.remove_group_member(uuid, uuid) to authenticated;

-- Liste des discussions : ajoute la photo et le réglage du groupe
create or replace function public.list_conversations() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row order by (row->>'last_message_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'title', c.title, 'avatar_path', c.avatar_path, 'only_admins_add', c.only_admins_add,
      'last_message_at', c.last_message_at, 'last_message_preview', c.last_message_preview,
      'unread', (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.deleted_at is null and m.created_at > me.last_read_at),
      'member_count', (select count(*) from conversation_members x where x.conversation_id = c.id),
      'other', case when c.kind = 'direct' then (select jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', p.avatar_url)
                   from conversation_members x join profiles p on p.id = x.user_id where x.conversation_id = c.id and x.user_id <> auth.uid() limit 1) end
    ) as row
    from conversations c join conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  ) t;
$$;

-- Stockage des photos de groupe : lecture publique (chemin non devinable), écriture réservée aux admins du groupe
create or replace function public.storage_is_conv_admin(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when (string_to_array(p_name, '/'))[1] ~ '^[0-9a-f-]{36}$'
    then exists (select 1 from conversation_members m where m.conversation_id = ((string_to_array(p_name, '/'))[1])::uuid and m.user_id = auth.uid() and m.role = 'admin')
    else false end;
$$;
revoke all on function public.storage_is_conv_admin(text) from public, anon;
grant execute on function public.storage_is_conv_admin(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-avatars', 'group-avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists gavatars_insert on storage.objects;
create policy gavatars_insert on storage.objects for insert to authenticated with check (bucket_id = 'group-avatars' and public.storage_is_conv_admin(name));
drop policy if exists gavatars_update on storage.objects;
create policy gavatars_update on storage.objects for update to authenticated using (bucket_id = 'group-avatars' and public.storage_is_conv_admin(name)) with check (bucket_id = 'group-avatars' and public.storage_is_conv_admin(name));
drop policy if exists gavatars_delete on storage.objects;
create policy gavatars_delete on storage.objects for delete to authenticated using (bucket_id = 'group-avatars' and public.storage_is_conv_admin(name));
