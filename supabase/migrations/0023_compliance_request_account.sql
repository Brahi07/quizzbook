-- Rattache chaque demande publique au compte de la même adresse (pour que l'administrateur puisse la traiter).
do $mig$
declare def text := pg_get_functiondef('public.admin_compliance()'::regprocedure);
  a text := 'select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at desc)';
begin
  execute replace(def, a, 'select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object(''account_id'', coalesce(d.user_id, (select u.id from auth.users u where lower(u.email) = d.email))) order by d.created_at desc)');
end $mig$;
