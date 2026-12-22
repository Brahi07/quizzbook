-- QuizzBook — migration 0020 : plage horaire d'un agent. La contrainte ai_agents_check (window_start < window_end) est conservée ;
-- agent_apply la vérifie avant l'écriture et renvoie un message compréhensible. En mode « heures fixes » la plage est inutilisée :
-- une plage incohérente y est remplacée par la plage par défaut.
do $mig$
declare def text := pg_get_functiondef('public.agent_apply(uuid,jsonb)'::regprocedure);
  marker text := '  update public.ai_agents set';
  guard text := $g$  if a.window_start >= a.window_end then
    if a.schedule_mode = 'fixed' then a.window_start := '08:00'; a.window_end := '21:00';
    else raise exception 'Plage horaire invalide : la fin (%) doit être après le début (%). Pour toute la journée, choisis 00:00 à 23:59.',
      to_char(a.window_end, 'HH24:MI'), to_char(a.window_start, 'HH24:MI');
    end if;
  end if;

$g$;
begin
  if position('Plage horaire invalide' in def) > 0 then return; end if;
  if position(marker in def) = 0 then raise exception 'agent_apply : point d''insertion introuvable'; end if;
  execute replace(def, marker, guard || marker);
end $mig$;
