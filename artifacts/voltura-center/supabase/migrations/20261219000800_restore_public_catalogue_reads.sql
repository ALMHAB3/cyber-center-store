begin;

-- Public catalogue RLS policies call is_admin() to include active rows for
-- visitors and all rows for the owner. Anonymous requests need EXECUTE on the
-- predicate; it still returns false for anon and does not grant row access.
grant execute on function public.is_admin() to anon;

notify pgrst, 'reload schema';
commit;
