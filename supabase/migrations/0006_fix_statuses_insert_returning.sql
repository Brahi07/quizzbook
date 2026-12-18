-- L'auteur voit toujours ses statuts (test direct sur la ligne) ; les autres passent par can_view_status.
-- Sans ce test direct, INSERT ... RETURNING échouait : la fonction ne voit pas la ligne en cours d'insertion.
drop policy if exists statuses_read on public.statuses;
create policy statuses_read on public.statuses for select to authenticated
  using (user_id = auth.uid() or public.can_view_status(id));
