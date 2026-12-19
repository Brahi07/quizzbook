-- 0012 : au plus 100 invitations de défi par heure et par utilisateur (anti-spam), non destructif
drop trigger if exists lim_invitations on public.challenge_participants;
create trigger lim_invitations before insert on public.challenge_participants
  for each row when (new.invited_by is not null)
  execute function public.limit_inserts('invited_by','100','1 hour');
