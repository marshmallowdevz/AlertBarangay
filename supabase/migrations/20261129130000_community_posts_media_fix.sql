-- Community posts ("Share a community post" in the resident Reels page).
--
-- Repairs databases where the community-media part of
-- 20261122172508_connect_incidents_notifications_and_community_media.sql never ran:
-- uploads failed with "Bucket not found" and inserts with
-- "column community_posts.media_path does not exist".
--
-- Safe to re-run. Paste into Supabase > SQL Editor and click Run.

-- 1. Columns the app writes: media_path (storage path) and media_type (image | video).
alter table public.community_posts
  add column if not exists media_path text,
  add column if not exists media_type text;

-- Old rows used a public media_url; new posts store a private media_path instead.
alter table public.community_posts
  alter column media_url drop not null;

alter table public.community_posts
  drop constraint if exists community_posts_media_type_check;
alter table public.community_posts
  add constraint community_posts_media_type_check
  check (media_type is null or media_type in ('image', 'video'));

alter table public.community_posts enable row level security;
revoke all on public.community_posts from public, anon;
grant select, insert, delete on public.community_posts to authenticated;

-- 2. Private storage bucket: photos (JPEG, PNG, WebP, GIF) and videos (MP4, WebM, MOV, 3GP), up to 40 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-media',
  'community-media',
  false,
  41943040,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3. Row-level security: active residents read the feed and manage only their own posts/files.
--    (public.is_active_resident() comes from 202611260002_resident_only_signup_and_role_rls.sql.)
drop policy if exists "Signed-in residents can view community posts" on public.community_posts;
drop policy if exists "Active residents can view community posts" on public.community_posts;
create policy "Active residents can view community posts"
  on public.community_posts for select to authenticated
  using (public.is_active_resident());

drop policy if exists "Residents can publish their own community posts" on public.community_posts;
drop policy if exists "Active residents can publish their own community posts" on public.community_posts;
create policy "Active residents can publish their own community posts"
  on public.community_posts for insert to authenticated
  with check (
    public.is_active_resident()
    and user_id = (select auth.uid())
    and (media_path is null or media_path like ((select auth.uid())::text || '/%'))
  );

drop policy if exists "Residents can delete their own community posts" on public.community_posts;
drop policy if exists "Active residents can delete their own community posts" on public.community_posts;
create policy "Active residents can delete their own community posts"
  on public.community_posts for delete to authenticated
  using (public.is_active_resident() and user_id = (select auth.uid()));

drop policy if exists "Residents can view community media" on storage.objects;
drop policy if exists "Active residents can view community media" on storage.objects;
create policy "Active residents can view community media"
  on storage.objects for select to authenticated
  using (bucket_id = 'community-media' and public.is_active_resident());

drop policy if exists "Residents can upload their own community media" on storage.objects;
drop policy if exists "Active residents can upload their own community media" on storage.objects;
create policy "Active residents can upload their own community media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-media'
    and public.is_active_resident()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents can delete their own community media" on storage.objects;
drop policy if exists "Active residents can delete their own community media" on storage.objects;
create policy "Active residents can delete their own community media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-media'
    and public.is_active_resident()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 4. Live feed updates.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_posts'
  ) then
    alter publication supabase_realtime add table public.community_posts;
  end if;
end $$;

-- Refresh PostgREST's schema cache so the new columns are usable immediately.
notify pgrst, 'reload schema';
