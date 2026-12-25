-- IA indisponible (quota ou saturation) : jusqu'à 6 tentatives réparties sur environ 5 h, au lieu de 3 en un quart d'heure.
do $m$
declare d text;
begin
  d := pg_get_functiondef('public.agent_job_fail(uuid,text,boolean)'::regprocedure);
  d := replace(d, 'retry := p_retryable and j.attempts < m;',
    'retry := p_retryable and j.attempts < (case when p_error like ''IA (quota)%'' or p_error like ''IA (overloaded)%'' then greatest(m, 6) else m end);');
  d := replace(d, 'next_attempt_at = now() + case when p_error like ''IA (quota)%'' then interval ''60 minutes'' * j.attempts else',
    'next_attempt_at = now() + case when p_error like ''IA (quota)%'' or p_error like ''IA (overloaded)%'' then (array[5,15,45,90,150])[least(j.attempts,5)] * interval ''1 minute'' else');
  if position('greatest(m, 6)' in d) = 0 or position('array[5,15,45,90,150]' in d) = 0 then raise exception 'motif agent_job_fail introuvable'; end if;
  execute d;

  d := pg_get_functiondef('public.agent_claim_job(uuid)'::regprocedure);
  d := replace(d, 'if j.attempts >= a.max_attempts then',
    'if j.attempts >= (case when j.error like ''IA (quota)%'' or j.error like ''IA (overloaded)%'' then greatest(a.max_attempts, 6) else a.max_attempts end) then');
  if position('greatest(a.max_attempts, 6)' in d) = 0 then raise exception 'motif agent_claim_job introuvable'; end if;
  execute d;
end $m$;
