-- Direct messages between one resident and one barangay official (Messenger-style).
-- Safe to re-run. Apply after 202611260003_report_messages.sql.
--
-- Privacy:
--   * Only the two participants can read a conversation or its messages. Admins are
--     deliberately NOT given access (no staff override in any policy below).
--   * Participants see each other's display name, role, position and photo only,
--     through the dm_* functions. Email addresses and phone numbers are never exposed.
--   * Image attachments live in a private bucket; only participants can read them.
--
-- Report threads (incident_messages) are unchanged and keep working alongside this.

set search_path = public, pg_catalog;

-- Incident cards in chat show the location label, which older databases may lack.
alter table public.incidents add column if not exists location_text text;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references public.profiles(id) on delete cascade,
  official_id uuid not null references public.profiles(id) on delete cascade,
  last_message_text text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  constraint conversations_pair_unique unique (resident_id, official_id),
  constraint conversations_distinct_people check (resident_id <> official_id)
);
create index if not exists conversations_resident_idx on public.conversations (resident_id, last_message_at desc nulls last);
create index if not exists conversations_official_idx on public.conversations (official_id, last_message_at desc nulls last);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  content text not null default '' check (char_length(content) <= 2000),
  -- Storage path in the private direct-message-attachments bucket ("<conversation id>/<file>").
  attachment_url text,
  incident_id uuid references public.incidents(id) on delete set null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint direct_messages_not_empty check (btrim(content) <> '' or attachment_url is not null or incident_id is not null)
);
create index if not exists direct_messages_conversation_created_idx on public.direct_messages (conversation_id, created_at);
create index if not exists direct_messages_unread_idx on public.direct_messages (conversation_id) where not is_read;

-- ---------------------------------------------------------------------------
-- Helpers (security definer so policies don't depend on profiles' own RLS)
-- ---------------------------------------------------------------------------
create or replace function public.dm_caller_role()
returns text language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true and p.role in ('resident', 'official');
$$;
revoke all on function public.dm_caller_role() from public, anon;
grant execute on function public.dm_caller_role() to authenticated;

create or replace function public.dm_is_participant(p_conversation uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations as c
    where c.id = p_conversation
      and (select auth.uid()) in (c.resident_id, c.official_id)
  );
$$;
revoke all on function public.dm_is_participant(uuid) from public, anon;
grant execute on function public.dm_is_participant(uuid) to authenticated;

-- Same check for a storage folder name. Compares as text so a non-UUID folder in any
-- bucket can never make a policy throw.
create or replace function public.dm_is_participant_folder(p_folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations as c
    where c.id::text = p_folder
      and (select auth.uid()) in (c.resident_id, c.official_id)
  );
$$;
revoke all on function public.dm_is_participant_folder(text) from public, anon;
grant execute on function public.dm_is_participant_folder(text) to authenticated;

-- True when the pair is an active resident and an active official.
create or replace function public.dm_valid_pair(p_resident uuid, p_official uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_resident and role = 'resident' and is_active = true)
     and exists (select 1 from public.profiles where id = p_official and role = 'official' and is_active = true);
$$;
revoke all on function public.dm_valid_pair(uuid, uuid) from public, anon;
grant execute on function public.dm_valid_pair(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Message stamping and conversation summary
-- ---------------------------------------------------------------------------
-- Sender, time and read state are always set by the database, whatever the browser sends.
create or replace function public.dm_stamp_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    new.sender_id := (select auth.uid());
  end if;
  new.created_at := now();
  new.is_read := false;
  new.read_at := null;
  new.content := btrim(coalesce(new.content, ''));
  return new;
end;
$$;
revoke all on function public.dm_stamp_message() from public, anon, authenticated;

drop trigger if exists direct_messages_stamp on public.direct_messages;
create trigger direct_messages_stamp before insert on public.direct_messages
for each row execute function public.dm_stamp_message();

-- Read receipts only move forward: a message can be marked read, never unread.
create or replace function public.dm_guard_read_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.is_read and not new.is_read then
    new.is_read := true;
    new.read_at := old.read_at;
  elsif new.is_read and not old.is_read then
    new.read_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.dm_guard_read_update() from public, anon, authenticated;

drop trigger if exists direct_messages_guard_read on public.direct_messages;
create trigger direct_messages_guard_read before update on public.direct_messages
for each row execute function public.dm_guard_read_update();

create or replace function public.dm_touch_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations
  set last_message_text = case
        when new.content <> '' then left(regexp_replace(new.content, '\s+', ' ', 'g'), 200)
        when new.attachment_url is not null then 'Sent a photo'
        else 'Shared an incident report'
      end,
      last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;
revoke all on function public.dm_touch_conversation() from public, anon, authenticated;

drop trigger if exists direct_messages_touch_conversation on public.direct_messages;
create trigger direct_messages_touch_conversation after insert on public.direct_messages
for each row execute function public.dm_touch_conversation();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.conversations enable row level security;
alter table public.direct_messages enable row level security;

revoke all on public.conversations, public.direct_messages from public, anon, authenticated;
grant select, insert on public.conversations to authenticated;
grant select on public.direct_messages to authenticated;
grant insert (conversation_id, content, attachment_url, incident_id) on public.direct_messages to authenticated;
-- The recipient may only flip read state; every other column is fixed.
grant update (is_read, read_at) on public.direct_messages to authenticated;
grant all on public.conversations, public.direct_messages to service_role;

drop policy if exists "Participants can read their conversations" on public.conversations;
create policy "Participants can read their conversations"
  on public.conversations for select to authenticated
  using ((select auth.uid()) in (resident_id, official_id));

-- Usually created through dm_open_conversation(); a direct insert must pass the same checks.
drop policy if exists "Residents and officials can start a conversation" on public.conversations;
create policy "Residents and officials can start a conversation"
  on public.conversations for insert to authenticated
  with check (
    (select auth.uid()) in (resident_id, official_id)
    and public.dm_valid_pair(resident_id, official_id)
  );
-- No update policy: the summary columns are maintained by dm_touch_conversation().

drop policy if exists "Participants can read messages" on public.direct_messages;
create policy "Participants can read messages"
  on public.direct_messages for select to authenticated
  using (public.dm_is_participant(conversation_id));

drop policy if exists "Participants can send messages" on public.direct_messages;
create policy "Participants can send messages"
  on public.direct_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.dm_caller_role() is not null
    and public.dm_is_participant(conversation_id)
    and (attachment_url is null or attachment_url like conversation_id::text || '/%')
    -- Residents may attach only their own reports; officials may attach any report.
    and (
      incident_id is null
      or public.dm_caller_role() = 'official'
      or exists (select 1 from public.incidents as i where i.id = incident_id and i.reporter_id = (select auth.uid()))
    )
  );

drop policy if exists "Recipients can mark messages read" on public.direct_messages;
create policy "Recipients can mark messages read"
  on public.direct_messages for update to authenticated
  using (public.dm_is_participant(conversation_id) and sender_id <> (select auth.uid()))
  with check (public.dm_is_participant(conversation_id) and sender_id <> (select auth.uid()) and is_read);

-- ---------------------------------------------------------------------------
-- Functions the apps call
-- ---------------------------------------------------------------------------
-- The caller's conversations with the other person's public details and unread count.
create or replace function public.dm_list_conversations()
returns table (
  id uuid, other_id uuid, other_name text, other_role text, other_position text, other_avatar_url text,
  last_message_text text, last_message_at timestamptz, unread_count integer, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id,
         other.id,
         coalesce(nullif(btrim(other.full_name), ''), case other.role when 'official' then 'Barangay official' else 'Resident' end),
         other.role,
         case when other.role = 'official' then nullif(btrim(coalesce(other.position, u.raw_user_meta_data ->> 'position')), '') end,
         other.avatar_url,
         c.last_message_text,
         c.last_message_at,
         (select count(*)::integer from public.direct_messages as m
           where m.conversation_id = c.id and not m.is_read and m.sender_id <> (select auth.uid())),
         c.created_at
  from public.conversations as c
  join public.profiles as other
    on other.id = case when c.resident_id = (select auth.uid()) then c.official_id else c.resident_id end
  left join auth.users as u on u.id = other.id
  where public.dm_caller_role() is not null
    and (select auth.uid()) in (c.resident_id, c.official_id)
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;
revoke all on function public.dm_list_conversations() from public, anon;
grant execute on function public.dm_list_conversations() to authenticated;

-- People the caller can start a chat with: officials for a resident, residents for an official.
create or replace function public.dm_list_contacts(p_search text default null)
returns table (id uuid, full_name text, role text, "position" text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id,
         coalesce(nullif(btrim(p.full_name), ''), case p.role when 'official' then 'Barangay official' else 'Resident' end),
         p.role,
         case when p.role = 'official' then nullif(btrim(coalesce(p.position, u.raw_user_meta_data ->> 'position')), '') end,
         p.avatar_url
  from public.profiles as p
  left join auth.users as u on u.id = p.id
  where p.is_active = true
    and p.id <> (select auth.uid())
    and p.role = case public.dm_caller_role() when 'resident' then 'official' when 'official' then 'resident' end
    and (
      coalesce(btrim(p_search), '') = ''
      or p.full_name ilike '%' || btrim(p_search) || '%'
      or coalesce(p.position, u.raw_user_meta_data ->> 'position', '') ilike '%' || btrim(p_search) || '%'
    )
  order by p.full_name
  limit 50;
$$;
revoke all on function public.dm_list_contacts(text) from public, anon;
grant execute on function public.dm_list_contacts(text) to authenticated;

-- Returns the conversation between the caller and p_other, creating it if needed.
create or replace function public.dm_open_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_role text := public.dm_caller_role();
  v_resident uuid;
  v_official uuid;
  v_id uuid;
begin
  if v_role is null then
    raise exception 'Only active residents and barangay officials can send direct messages.' using errcode = '42501';
  end if;
  if v_role = 'resident' then
    v_resident := (select auth.uid()); v_official := p_other;
  else
    v_resident := p_other; v_official := (select auth.uid());
  end if;
  if not public.dm_valid_pair(v_resident, v_official) then
    raise exception 'You can only message an active % here.', case v_role when 'resident' then 'barangay official' else 'resident' end
      using errcode = '42501';
  end if;
  insert into public.conversations (resident_id, official_id)
  values (v_resident, v_official)
  on conflict (resident_id, official_id) do nothing;
  select c.id into v_id from public.conversations as c
  where c.resident_id = v_resident and c.official_id = v_official;
  return v_id;
end;
$$;
revoke all on function public.dm_open_conversation(uuid) from public, anon;
grant execute on function public.dm_open_conversation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Private image attachments
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('direct-message-attachments', 'direct-message-attachments', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Conversation participants can read attachments" on storage.objects;
create policy "Conversation participants can read attachments" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'direct-message-attachments'
    and public.dm_is_participant_folder((storage.foldername(name))[1])
  );

drop policy if exists "Conversation participants can upload attachments" on storage.objects;
create policy "Conversation participants can upload attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'direct-message-attachments'
    and public.dm_caller_role() is not null
    and public.dm_is_participant_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------------------
-- Realtime (postgres_changes honours the select policies above)
-- ---------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.direct_messages;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null;
end $$;

comment on table public.conversations is 'One private thread per resident and barangay official. Readable only by the two participants.';
comment on table public.direct_messages is 'Messages in a conversation. Readable only by its participants; admins have no access.';
