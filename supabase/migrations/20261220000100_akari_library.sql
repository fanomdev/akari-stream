-- AKARI — user profiles and private library
-- ---------------------------------------------------------------------------
-- Matches the browser client in src/components/providers/LibraryProvider.tsx:
--   watchlists        upsert onConflict user_id,content_id
--   watch_history     upsert onConflict user_id,content_id,episode,source_id
--   playback_progress upsert onConflict user_id,content_id,episode,source_id
--
-- Catalog metadata is NOT duplicated here. Rows only snapshot what the user
-- saved (title, poster, etc.) so the library renders without provider calls.
-- Every table is private per user via row-level security.
--
-- Run with `supabase db push` or paste into the Supabase SQL editor as a
-- project owner (the auth.users triggers need that privilege).
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 1. Profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Public-facing account basics for AKARI. One row per auth.users row, created by trigger.';

-- ---------------------------------------------------------------------------
-- 2. Watchlist
-- ---------------------------------------------------------------------------
create table if not exists public.watchlists (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content_id text not null check (char_length(content_id) between 1 and 160),
  kind text not null check (kind in ('anime', 'movie')),
  title text not null check (char_length(title) between 1 and 500),
  poster text check (poster is null or char_length(poster) <= 2048),
  year integer check (year is null or year between 1800 and 2200),
  score integer check (score is null or score between 0 and 1000),
  format text check (format is null or char_length(format) <= 80),
  genres text[] not null default '{}'::text[] check (cardinality(genres) <= 32),
  added_at timestamptz not null default now(),
  constraint watchlists_user_content_key unique (user_id, content_id)
);

comment on table public.watchlists is 'Private per-user saved titles. content_id is the provider id (AniList numeric or ia-/tmdb- prefixed).';

create index if not exists watchlists_user_added_idx
  on public.watchlists (user_id, added_at desc);

-- ---------------------------------------------------------------------------
-- 3. Watch history (Continue watching)
-- ---------------------------------------------------------------------------
create table if not exists public.watch_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content_id text not null check (char_length(content_id) between 1 and 160),
  kind text not null check (kind in ('anime', 'movie')),
  title text not null check (char_length(title) between 1 and 500),
  poster text check (poster is null or char_length(poster) <= 2048),
  episode integer not null default 1 check (episode between 0 and 100000),
  source_id text not null default 'default' check (char_length(source_id) between 1 and 120),
  source_label text check (source_label is null or char_length(source_label) <= 200),
  position_seconds integer not null default 0 check (position_seconds >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint watch_history_user_item_key unique (user_id, content_id, episode, source_id)
);

comment on table public.watch_history is 'Private per-user viewing history, one row per title/episode/source.';

create index if not exists watch_history_user_updated_idx
  on public.watch_history (user_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 4. Playback progress (resume positions)
-- ---------------------------------------------------------------------------
create table if not exists public.playback_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content_id text not null check (char_length(content_id) between 1 and 160),
  kind text not null check (kind in ('anime', 'movie')),
  episode integer not null default 1 check (episode between 0 and 100000),
  source_id text not null default 'default' check (char_length(source_id) between 1 and 120),
  position_seconds integer not null default 0 check (position_seconds >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint playback_progress_user_item_key unique (user_id, content_id, episode, source_id)
);

comment on table public.playback_progress is 'Private per-user resume positions. Kept in sync with watch_history by the client.';

create index if not exists playback_progress_user_updated_idx
  on public.playback_progress (user_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 5. Auth triggers: create a profile for every new account and mirror the
--    display_name metadata the account panel writes.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.handle_user_metadata_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set display_name = nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60), '')
  where id = new.id;
  return new;
end;
$$;

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_user_metadata_update() from public, anon, authenticated;
revoke all on function public.set_profile_updated_at() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_metadata_updated on auth.users;
create trigger on_auth_user_metadata_updated
  after update of raw_user_meta_data on auth.users
  for each row execute function public.handle_user_metadata_update();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profile_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Privileges
--    Supabase grants broad table access to anon/authenticated by default, so
--    start from zero and grant only what authenticated users need.
-- ---------------------------------------------------------------------------
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.watchlists from anon, authenticated;
revoke all on table public.watch_history from anon, authenticated;
revoke all on table public.playback_progress from anon, authenticated;

grant select, insert, update, delete on table public.watchlists to authenticated;
grant select, insert, update, delete on table public.watch_history to authenticated;
grant select, insert, update, delete on table public.playback_progress to authenticated;
grant select, insert, update on table public.profiles to authenticated;

grant all on table public.profiles to service_role;
grant all on table public.watchlists to service_role;
grant all on table public.watch_history to service_role;
grant all on table public.playback_progress to service_role;

-- ---------------------------------------------------------------------------
-- 7. Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.watch_history enable row level security;
alter table public.playback_progress enable row level security;

-- Profiles: each user can only read and edit their own row.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Watchlist: full CRUD on your own rows only.
drop policy if exists watchlists_select_own on public.watchlists;
create policy watchlists_select_own on public.watchlists
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists watchlists_insert_own on public.watchlists;
create policy watchlists_insert_own on public.watchlists
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists watchlists_update_own on public.watchlists;
create policy watchlists_update_own on public.watchlists
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists watchlists_delete_own on public.watchlists;
create policy watchlists_delete_own on public.watchlists
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Watch history: full CRUD on your own rows only.
drop policy if exists watch_history_select_own on public.watch_history;
create policy watch_history_select_own on public.watch_history
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists watch_history_insert_own on public.watch_history;
create policy watch_history_insert_own on public.watch_history
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists watch_history_update_own on public.watch_history;
create policy watch_history_update_own on public.watch_history
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists watch_history_delete_own on public.watch_history;
create policy watch_history_delete_own on public.watch_history
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Playback progress: full CRUD on your own rows only.
drop policy if exists playback_progress_select_own on public.playback_progress;
create policy playback_progress_select_own on public.playback_progress
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists playback_progress_insert_own on public.playback_progress;
create policy playback_progress_insert_own on public.playback_progress
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists playback_progress_update_own on public.playback_progress;
create policy playback_progress_update_own on public.playback_progress
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists playback_progress_delete_own on public.playback_progress;
create policy playback_progress_delete_own on public.playback_progress
  for delete to authenticated
  using (user_id = (select auth.uid()));

commit;
