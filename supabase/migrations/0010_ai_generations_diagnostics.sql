-- Diagnostic des générations IA : modèle utilisé, durée, nombre de lots
alter table public.ai_generations add column if not exists model text;
alter table public.ai_generations add column if not exists duration_ms int;
alter table public.ai_generations add column if not exists batches int;
