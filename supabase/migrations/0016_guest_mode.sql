-- Mode visiteur : lecture des quiz publiés et jeu sans compte. Rien n'est enregistré pour un visiteur
-- (ni score, ni record, ni classement) ; défis, messagerie, profil… restent réservés aux comptes.

-- Lecture publique, limitée aux quiz publiés et aux colonnes non sensibles.
grant select (id, creator_id, title, description, category, difficulty, status, timed, question_count, play_count, like_count, comment_count, created_at, published_at, bg_image_path, theme) on public.quizzes to anon;
grant select (id, quiz_id, position, text) on public.quiz_questions to anon;   -- sans l'explication (donnée après réponse)
grant select (id, question_id, position, text) on public.quiz_answers to anon; -- les bonnes réponses sont dans une autre table, fermée
grant select (id, username, avatar_url, qb_id) on public.profiles to anon;     -- ni bio ni date d'inscription

drop policy if exists quizzes_read_anon on public.quizzes;
drop policy if exists questions_read_anon on public.quiz_questions;
drop policy if exists answers_read_anon on public.quiz_answers;
drop policy if exists profiles_read_anon on public.profiles;
create policy quizzes_read_anon on public.quizzes for select to anon using (status = 'published');
create policy questions_read_anon on public.quiz_questions for select to anon
  using (exists (select 1 from public.quizzes z where z.id = quiz_questions.quiz_id and z.status = 'published'));
create policy answers_read_anon on public.quiz_answers for select to anon
  using (exists (select 1 from public.quiz_questions qq join public.quizzes z on z.id = qq.quiz_id
                 where qq.id = quiz_answers.question_id and z.status = 'published'));
-- Seuls les auteurs d'au moins un quiz publié sont visibles (pas d'annuaire des membres pour les anonymes).
create policy profiles_read_anon on public.profiles for select to anon
  using (exists (select 1 from public.quizzes z where z.creator_id = profiles.id and z.status = 'published'));

-- Correction d'une réponse pour un visiteur : sans tentative ni écriture.
create or replace function public.guest_answer(p_quiz uuid, p_question uuid, p_answer uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k uuid; ex text;
begin
  if not exists (select 1 from quizzes where id = p_quiz and status = 'published') then raise exception 'quiz indisponible'; end if;
  if not exists (select 1 from quiz_questions where id = p_question and quiz_id = p_quiz) then raise exception 'question invalide'; end if;
  if not exists (select 1 from quiz_answers where id = p_answer and question_id = p_question) then raise exception 'réponse invalide'; end if;
  select answer_id into k from quiz_answer_keys where question_id = p_question;
  select explanation into ex from quiz_questions where id = p_question;
  return jsonb_build_object('is_correct', k = p_answer, 'correct_answer_id', k, 'explanation', ex);
end $$;
revoke all on function public.guest_answer(uuid, uuid, uuid) from public, authenticated;
grant execute on function public.guest_answer(uuid, uuid, uuid) to anon;
