-- SoundCloud Desktop <-> Android Bidirectional Sync Schema & RLS
-- Apply in Supabase SQL Editor or via Supabase CLI (`supabase db push`).

create extension if not exists pgcrypto;

create table if not exists public.sync_accounts (
  user_urn text primary key,
  sync_key_hash text not null,
  updated_at bigint not null
);

create or replace function public.current_sync_key_hash()
returns text
language sql
stable
as $$
  select encode(
    extensions.digest(
      coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function public.register_sync_account(
  p_user_urn text,
  p_sync_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_next_hash text;
  v_existing_hash text;
  v_header_hash text;
begin
  if p_user_urn is null or btrim(p_user_urn) = '' or p_sync_key is null or btrim(p_sync_key) = '' then
    raise exception 'p_user_urn and p_sync_key are required' using errcode = '22023';
  end if;

  v_next_hash := encode(extensions.digest(p_sync_key, 'sha256'), 'hex');
  v_header_hash := public.current_sync_key_hash();

  select sync_key_hash
    into v_existing_hash
    from public.sync_accounts
   where user_urn = p_user_urn;

  if v_existing_hash is not null and v_existing_hash <> v_next_hash and v_header_hash <> v_existing_hash then
    raise exception 'Sync account already claimed with another key' using errcode = '42501';
  end if;

  insert into public.sync_accounts (user_urn, sync_key_hash, updated_at)
  values (p_user_urn, v_next_hash, v_now)
  on conflict (user_urn) do update
    set sync_key_hash = excluded.sync_key_hash,
        updated_at = excluded.updated_at;

  return jsonb_build_object(
    'user_urn', p_user_urn,
    'updated_at', v_now
  );
end;
$$;

revoke all on function public.register_sync_account(text, text) from public;
grant execute on function public.register_sync_account(text, text) to anon, authenticated;

create table if not exists public.sync_likes (
  user_urn text not null,
  track_urn text not null,
  liked boolean not null,
  track_json jsonb,
  updated_at bigint not null,
  device_id text not null,
  primary key (user_urn, track_urn)
);

create index if not exists idx_sync_likes_user_updated
  on public.sync_likes (user_urn, updated_at desc);

create table if not exists public.sync_playlists (
  user_urn text not null,
  playlist_urn text not null,
  title text not null,
  description text,
  sharing text not null default 'public',
  artwork_url text,
  track_urns jsonb not null default '[]'::jsonb,
  tracks_json jsonb not null default '[]'::jsonb,
  deleted boolean not null default false,
  revision bigint not null default 0,
  updated_at bigint not null,
  device_id text not null,
  primary key (user_urn, playlist_urn)
);

create index if not exists idx_sync_playlists_user_updated
  on public.sync_playlists (user_urn, updated_at desc);

create table if not exists public.sync_history (
  user_urn text not null,
  entry_id text not null,
  track_urn text not null,
  title text not null,
  artist_name text not null default '',
  artist_urn text,
  artwork_url text,
  duration_ms integer not null default 0,
  played_at bigint not null,
  updated_at bigint not null,
  device_id text not null,
  primary key (user_urn, entry_id)
);

create index if not exists idx_sync_history_user_updated
  on public.sync_history (user_urn, updated_at desc);

create table if not exists public.sync_queue (
  user_urn text primary key,
  queue_json jsonb not null default '[]'::jsonb,
  original_queue_json jsonb,
  queue_index integer not null default -1,
  shuffle boolean not null default false,
  repeat text not null default 'off',
  updated_at bigint not null,
  device_id text not null
);

create table if not exists public.sync_playback (
  user_urn text primary key,
  track_urn text,
  track_json jsonb,
  position_ms integer not null default 0,
  is_playing boolean not null default false,
  playback_rate real not null default 1.0,
  updated_at bigint not null,
  device_id text not null
);

-- Enable Row Level Security on all sync tables
alter table public.sync_accounts enable row level security;
alter table public.sync_likes enable row level security;
alter table public.sync_playlists enable row level security;
alter table public.sync_history enable row level security;
alter table public.sync_queue enable row level security;
alter table public.sync_playback enable row level security;

drop policy if exists sync_accounts_self_select on public.sync_accounts;
create policy sync_accounts_self_select
  on public.sync_accounts
  for select
  to anon, authenticated
  using (sync_key_hash = public.current_sync_key_hash());

drop policy if exists sync_likes_rls on public.sync_likes;
create policy sync_likes_rls
  on public.sync_likes
  for all
  to anon, authenticated
  using (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_likes.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  )
  with check (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_likes.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  );

drop policy if exists sync_playlists_rls on public.sync_playlists;
create policy sync_playlists_rls
  on public.sync_playlists
  for all
  to anon, authenticated
  using (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_playlists.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  )
  with check (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_playlists.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  );

drop policy if exists sync_history_rls on public.sync_history;
create policy sync_history_rls
  on public.sync_history
  for all
  to anon, authenticated
  using (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_history.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  )
  with check (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_history.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  );

drop policy if exists sync_queue_rls on public.sync_queue;
create policy sync_queue_rls
  on public.sync_queue
  for all
  to anon, authenticated
  using (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_queue.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  )
  with check (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_queue.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  );

drop policy if exists sync_playback_rls on public.sync_playback;
create policy sync_playback_rls
  on public.sync_playback
  for all
  to anon, authenticated
  using (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_playback.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  )
  with check (
    exists (
      select 1
      from public.sync_accounts a
      where a.user_urn = sync_playback.user_urn
        and a.sync_key_hash = encode(
          extensions.digest(
            coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-sync-key', ''),
            'sha256'
          ),
          'hex'
        )
    )
  );

-- Ensure Realtime broadcasts full row payloads for synced tables
alter table public.sync_likes replica identity full;
alter table public.sync_playlists replica identity full;
alter table public.sync_history replica identity full;
alter table public.sync_queue replica identity full;
alter table public.sync_playback replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table
        public.sync_likes,
        public.sync_playlists,
        public.sync_history,
        public.sync_queue,
        public.sync_playback;
    exception
      when duplicate_object then null;
    end;
  end if;
end;
$$;
