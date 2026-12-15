-- Pas de vérification e-mail à l'inscription : tout compte est confirmé à la création.
create or replace function public.auto_confirm_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;
revoke all on function public.auto_confirm_email() from public, anon, authenticated;

create trigger auto_confirm_email_before_insert
before insert on auth.users
for each row execute function public.auto_confirm_email();
