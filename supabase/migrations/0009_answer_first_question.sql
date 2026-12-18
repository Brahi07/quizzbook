-- Un seul aller-retour réseau pour répondre depuis le fil (démarrage de la tentative + réponse verrouillée)
create or replace function public.answer_first_question(p_quiz uuid, p_question uuid, p_answer uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare aid uuid; res jsonb;
begin
  aid := public.start_attempt(p_quiz);
  res := public.answer_question(aid, p_question, p_answer);
  return res || jsonb_build_object('attempt_id', aid);
end $$;
revoke execute on function public.answer_first_question(uuid, uuid, uuid) from public, anon;
grant execute on function public.answer_first_question(uuid, uuid, uuid) to authenticated;
