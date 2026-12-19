-- 0013 : photos de profil (non destructif)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Une photo modifiée par l'utilisateur doit venir de SON dossier du bucket « avatars »
-- (empêche une image externe servant à pister ceux qui consultent le profil). Retirer la photo (null) reste permis.
create or replace function public.check_avatar_url() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null and auth.uid() is not null then
    if new.avatar_url not like 'https://ojwezgkzncfjmhmhuygb.supabase.co/storage/v1/object/public/avatars/' || new.id::text || '/%' then
      raise exception 'photo de profil invalide';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.check_avatar_url() from public, anon, authenticated;
drop trigger if exists trg_check_avatar on public.profiles;
create trigger trg_check_avatar before update of avatar_url on public.profiles for each row execute function public.check_avatar_url();
