-- Live "Registered residents" list on the official dashboard. Safe to re-run.
-- Realtime still applies the profiles select policy, so officials receive changes for the
-- profiles they can already read, and residents only for their own.
do $$ begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;
