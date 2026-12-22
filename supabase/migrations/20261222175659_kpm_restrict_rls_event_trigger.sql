-- Restrict direct RPC execution of the default RLS event trigger, when installed by Supabase.
do $$ begin if to_regprocedure('public.rls_auto_enable()') is not null then revoke execute on function public.rls_auto_enable() from public, anon, authenticated; end if; end $$;
