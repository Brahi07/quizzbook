-- QuizzBook — migration 0019 : quota IA atteint -> nouvel essai espacé d'une heure ou plus (au lieu de quelques minutes).
create or replace function public.agent_job_fail(p_job uuid, p_error text, p_retryable boolean) returns void
language plpgsql security definer set search_path = public as $$
declare j public.agent_jobs; m int; retry boolean;
begin
  select * into j from public.agent_jobs where id = p_job for update;
  if not found or j.status <> 'running' then return; end if;
  select max_attempts into m from public.ai_agents where id = j.agent_id;
  retry := p_retryable and j.attempts < m;
  if retry then
    update public.agent_jobs set status = 'pending', locked_until = null, error = left(p_error, 300),
      next_attempt_at = now() + case when p_error like 'IA (quota)%' then interval '60 minutes' * j.attempts else case j.attempts when 1 then interval '3 minutes' when 2 then interval '10 minutes' else interval '30 minutes' end end
    where id = p_job;
  else
    update public.agent_jobs set status = 'failed', locked_until = null, error = left(p_error, 300), finished_at = now() where id = p_job;
  end if;
  insert into public.agent_logs (agent_id, job_id, level, message)
  values (j.agent_id, p_job, case when retry then 'warn' else 'error' end,
          (case when retry then 'tentative ' || j.attempts || ' échouée, nouvel essai prévu : ' else 'échec définitif : ' end) || left(p_error, 400));
end $$;
