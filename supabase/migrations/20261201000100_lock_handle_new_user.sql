-- Supabase security warnings on handle_new_user (shared by Memoria and Nabu).
-- It is the trigger that creates a profiles row when someone signs up. Triggers run it
-- without checking EXECUTE, so taking EXECUTE away from the API roles changes nothing
-- for sign-up; it only stops the function being listed as callable at /rest/v1/rpc.
-- Pinning search_path stops anyone shadowing public.profiles with another schema.

revoke execute on function public.handle_new_user() from public, anon, authenticated;
alter function public.handle_new_user() set search_path = '';

-- Before (1 Dec 2026): anon and authenticated could EXECUTE; search_path not set.
-- Undo:
--   grant execute on function public.handle_new_user() to public, anon, authenticated;
--   alter function public.handle_new_user() reset search_path;
