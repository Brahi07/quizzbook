-- 0012 : sons étendus, thèmes visuels des quiz, arrière-plans de discussion
-- Non destructif : uniquement des ajouts. Les anciens quiz reçoivent le thème « default » (rendu actuel).

-- ===== 1. Sons : nouveaux événements =====
alter table public.sound_settings drop constraint if exists sound_settings_event_check;
alter table public.sound_settings add constraint sound_settings_event_check
  check (event = any (array['correct','wrong','like','scroll','swipe','finish','record','message_in','message_out','challenge_win','challenge_lose']));
insert into public.sound_settings (event) values ('finish'),('record'),('message_in'),('message_out'),('challenge_win'),('challenge_lose')
  on conflict (event) do nothing;

-- ===== 2. Thème visuel des quiz =====
alter table public.quizzes add column if not exists theme text not null default 'default';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'quizzes_theme_check' and conrelid = 'public.quizzes'::regclass) then
    alter table public.quizzes add constraint quizzes_theme_check
      check (theme in ('default','ocean','nature','energie','nuit','royal','passion','minimal','espace','afrique','tech'));
  end if;
end $$;
-- Le thème est purement visuel : seul le créateur le modifie (politique quizzes_update_own), jamais les permissions ni les données.
grant insert (theme), update (theme) on public.quizzes to authenticated;

-- ===== 3. Bibliothèque d'arrière-plans de discussion (gérée par les administrateurs) =====
create table if not exists public.chat_backgrounds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  path text not null,
  thumb_path text not null,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chat_backgrounds enable row level security;
revoke all on public.chat_backgrounds from anon;
revoke truncate, references, trigger on public.chat_backgrounds from authenticated;
drop policy if exists cb_read on public.chat_backgrounds;
drop policy if exists cb_admin_insert on public.chat_backgrounds;
drop policy if exists cb_admin_update on public.chat_backgrounds;
drop policy if exists cb_admin_delete on public.chat_backgrounds;
create policy cb_read on public.chat_backgrounds for select to authenticated using (active or public.is_admin());
create policy cb_admin_insert on public.chat_backgrounds for insert to authenticated with check (public.is_admin());
create policy cb_admin_update on public.chat_backgrounds for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cb_admin_delete on public.chat_backgrounds for delete to authenticated using (public.is_admin());

-- Choix personnel, par conversation : chacun ne voit et ne modifie que ses propres préférences.
create table if not exists public.conversation_prefs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  background_id uuid references public.chat_backgrounds(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
alter table public.conversation_prefs enable row level security;
revoke all on public.conversation_prefs from anon;
revoke truncate, references, trigger on public.conversation_prefs from authenticated;
drop policy if exists cprefs_read on public.conversation_prefs;
drop policy if exists cprefs_insert on public.conversation_prefs;
drop policy if exists cprefs_update on public.conversation_prefs;
drop policy if exists cprefs_delete on public.conversation_prefs;
create policy cprefs_read on public.conversation_prefs for select to authenticated using (user_id = auth.uid());
create policy cprefs_insert on public.conversation_prefs for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(conversation_id)
    and (background_id is null or exists (select 1 from public.chat_backgrounds b where b.id = background_id and b.active)));
create policy cprefs_update on public.conversation_prefs for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(conversation_id)
    and (background_id is null or exists (select 1 from public.chat_backgrounds b where b.id = background_id and b.active)));
create policy cprefs_delete on public.conversation_prefs for delete to authenticated using (user_id = auth.uid());

-- Images : bucket privé (URLs signées). Lecture : images actives (ou toutes pour l'admin). Écriture : admin uniquement.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-backgrounds', 'chat-backgrounds', false, 2097152, array['image/jpeg','image/webp','image/png'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/webp','image/png'];

drop policy if exists cbg_read on storage.objects;
drop policy if exists cbg_insert on storage.objects;
drop policy if exists cbg_update on storage.objects;
drop policy if exists cbg_delete on storage.objects;
create policy cbg_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-backgrounds' and (public.is_admin()
    or exists (select 1 from public.chat_backgrounds b where b.active and (b.path = name or b.thumb_path = name))));
create policy cbg_insert on storage.objects for insert to authenticated with check (bucket_id = 'chat-backgrounds' and public.is_admin());
create policy cbg_update on storage.objects for update to authenticated using (bucket_id = 'chat-backgrounds' and public.is_admin());
create policy cbg_delete on storage.objects for delete to authenticated using (bucket_id = 'chat-backgrounds' and public.is_admin());
