-- Pseudo de secours si l'adresse e-mail ou le profil OAuth ne donne pas un pseudo valide (2 à 30 caractères)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare uname text;
begin
  uname := left(coalesce(nullif(trim(new.raw_user_meta_data->>'username'),''), nullif(trim(new.raw_user_meta_data->>'full_name'),''), split_part(new.email,'@',1)), 30);
  if uname is null or char_length(uname) < 2 then
    uname := 'joueur' || substr(replace(new.id::text,'-',''), 1, 6);
  end if;
  insert into public.profiles (id, qb_id, username, avatar_url)
  values (new.id, public.gen_qb_id(), uname, coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'));
  return new;
end $$;
