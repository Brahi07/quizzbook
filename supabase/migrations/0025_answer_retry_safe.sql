-- Renvoyer une réponse ou une soumission déjà enregistrée au lieu d'une erreur : le client peut réessayer sans risque après une coupure réseau.
do $m$
declare d text;
begin
  d := pg_get_functiondef('public.answer_question(uuid,uuid,uuid)'::regprocedure);
  d := replace(d, $a$if exists (select 1 from quiz_attempt_answers where attempt_id = p_attempt_id and question_id = p_question_id) then raise exception 'question déjà répondue'; end if;$a$,
    $b$if exists (select 1 from quiz_attempt_answers where attempt_id = p_attempt_id and question_id = p_question_id) then
    -- La première réponse reste la seule valable.
    return (select jsonb_build_object('is_correct', aa.is_correct, 'answer_id', aa.answer_id, 'correct_answer_id', kk.answer_id)
      from quiz_attempt_answers aa join quiz_answer_keys kk on kk.question_id = aa.question_id
      where aa.attempt_id = p_attempt_id and aa.question_id = p_question_id);
  end if;$b$);
  if position('La première réponse reste' in d) = 0 then raise exception 'motif answer_question introuvable'; end if;
  execute d;

  d := pg_get_functiondef('public.submit_attempt(uuid,jsonb)'::regprocedure);
  d := replace(d, $a$if att.status = 'finished' then raise exception 'tentative déjà soumise'; end if;$a$,
    $b$if att.status = 'finished' then
    return jsonb_build_object('score', att.score, 'total', att.total, 'pct', case when att.total = 0 then 0 else round(att.score * 100.0 / att.total, 2) end,
      'wrong', att.total - att.score, 'duration_ms', att.duration_ms, 'new_record', false, 'challenge_id', att.challenge_id,
      'review', (select coalesce(jsonb_agg(jsonb_build_object('question_id', qq.id, 'position', qq.position, 'text', qq.text, 'explanation', qq.explanation,
          'correct_answer_id', k.answer_id, 'given_answer_id', aa.answer_id, 'is_correct', coalesce(aa.is_correct,false)) order by qq.position), '[]'::jsonb)
        from quiz_questions qq join quiz_answer_keys k on k.question_id = qq.id
        left join quiz_attempt_answers aa on aa.question_id = qq.id and aa.attempt_id = att.id where qq.quiz_id = att.quiz_id));
  end if;$b$);
  if position('''new_record'', false' in d) = 0 then raise exception 'motif submit_attempt introuvable'; end if;
  execute d;
end $m$;
