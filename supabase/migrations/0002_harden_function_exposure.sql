-- Move RLS helper functions out of the API-exposed schema
create schema if not exists private;
grant usage on schema private to anon, authenticated;
alter function public.is_family_member(uuid) set schema private;
alter function public.can_edit_family(uuid) set schema private;
alter function public.is_family_keeper(uuid) set schema private;
revoke execute on function private.is_family_member(uuid) from public;
revoke execute on function private.can_edit_family(uuid) from public;
revoke execute on function private.is_family_keeper(uuid) from public;
grant execute on function private.is_family_member(uuid) to anon, authenticated;
grant execute on function private.can_edit_family(uuid) to anon, authenticated;
grant execute on function private.is_family_keeper(uuid) to anon, authenticated;
revoke execute on function public.create_family(text) from public, anon;
grant execute on function public.create_family(text) to authenticated;
revoke execute on function public.get_shared_summary(text) from public;
grant execute on function public.get_shared_summary(text) to anon, authenticated;
