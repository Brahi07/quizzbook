-- Durcissement : search_path fixé ; la suppression de compte passe uniquement par la fonction Edge « account » (qui efface les fichiers).
alter function public.block_moderated_quiz() set search_path = public;
revoke execute on function public.delete_my_account() from public, anon, authenticated;
