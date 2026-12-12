-- Mantles: highlights and notes synced per account, plus profiles, friends and a shared feed.
-- Run this once in the Supabase dashboard (SQL Editor → New query → paste → Run).
--
-- Row Level Security means every row belongs to one signed-in user, and the database itself
-- refuses to show or change anyone else's rows, whatever the app asks for.
-- Times are milliseconds since 1970, set by the device that made the change; the newest wins.

create table if not exists public.highlights (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  verse text not null,                -- "John.3.16"
  color text,                         -- yellow | green | blue | pink
  deleted boolean not null default false,
  updated_at bigint not null,
  primary key (user_id, verse)
);

create table if not exists public.notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ref text not null,                  -- "John.3.16" or a range like "John.3.17-18"
  body text not null default '',
  created_at bigint,
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, ref)
);

alter table public.highlights enable row level security;
alter table public.notes enable row level security;

drop policy if exists "own highlights" on public.highlights;
create policy "own highlights" on public.highlights
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own notes" on public.notes;
create policy "own notes" on public.notes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Newer projects don't grant table access automatically. Signed-in people get access here;
-- the policies above still limit them to their own rows. Signed-out visitors get none.
grant select, insert, update, delete on public.highlights, public.notes to authenticated;
revoke all on public.highlights, public.notes from anon;

-- ---------- Social: profiles, friends, shared verses, shared notes, comments ----------
-- Safe to run again: it only adds what's missing.

-- A public face for an account. Every signed-in person can read profiles (to find friends by
-- username); only the owner can write theirs.
create table if not exists public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 200),
  created_at timestamptz not null default now()
);

-- A friend request is a row from requester to addressee; accepting it makes them friends.
create table if not exists public.friendships (
  requester uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
-- One row per pair, whichever way round.
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

-- Whether the signed-in person and `other` are friends. Runs with the owner's rights so policies
-- can use it without looping through friendships' own policies.
create or replace function public.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = (select auth.uid()) and f.addressee = other)
        or (f.addressee = (select auth.uid()) and f.requester = other))
  )
$$;

-- Notes are private unless set to 'friends'.
alter table public.notes add column if not exists visibility text not null default 'private'
  check (visibility in ('private', 'friends'));

-- A verse or passage posted to friends' feeds, with an optional thought.
create table if not exists public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ref text not null check (char_length(ref) <= 40),
  body text not null default '' check (char_length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists shares_user on public.shares (user_id, created_at desc);

-- Comments on a shared note, by the note's owner or their friends.
create table if not exists public.note_comments (
  id uuid primary key default gen_random_uuid(),
  note_user uuid not null,
  note_ref text not null,
  author uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (note_user, note_ref) references public.notes (user_id, ref) on delete cascade
);
create index if not exists note_comments_note on public.note_comments (note_user, note_ref, created_at);

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.shares enable row level security;
alter table public.note_comments enable row level security;

drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select to authenticated using (true);
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "my friendships" on public.friendships;
create policy "my friendships" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
drop policy if exists "send request" on public.friendships;
create policy "send request" on public.friendships for insert to authenticated
  with check ((select auth.uid()) = requester and status = 'pending');
drop policy if exists "accept request" on public.friendships;
create policy "accept request" on public.friendships for update to authenticated
  using ((select auth.uid()) = addressee) with check ((select auth.uid()) = addressee and status = 'accepted');
drop policy if exists "end friendship" on public.friendships;
create policy "end friendship" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

-- Friends can read (never change) notes set to 'friends'. "own notes" above still covers your own.
drop policy if exists "friends read shared notes" on public.notes;
create policy "friends read shared notes" on public.notes for select to authenticated
  using (visibility = 'friends' and not deleted and public.is_friend(user_id));

drop policy if exists "see shares" on public.shares;
create policy "see shares" on public.shares for select to authenticated
  using ((select auth.uid()) = user_id or public.is_friend(user_id));
drop policy if exists "post shares" on public.shares;
create policy "post shares" on public.shares for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "delete own shares" on public.shares;
create policy "delete own shares" on public.shares for delete to authenticated using ((select auth.uid()) = user_id);

-- The notes subqueries run under the notes policies, so they only find notes the person may see.
drop policy if exists "see comments" on public.note_comments;
create policy "see comments" on public.note_comments for select to authenticated
  using ((select auth.uid()) in (author, note_user)
    or exists (select 1 from public.notes n where n.user_id = note_user and n.ref = note_ref));
drop policy if exists "write comments" on public.note_comments;
create policy "write comments" on public.note_comments for insert to authenticated
  with check ((select auth.uid()) = author
    and exists (select 1 from public.notes n where n.user_id = note_user and n.ref = note_ref and not n.deleted));
drop policy if exists "delete comments" on public.note_comments;
create policy "delete comments" on public.note_comments for delete to authenticated
  using ((select auth.uid()) in (author, note_user));

-- Column-level grants: accepting a request can change only its status, never who it's between.
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, delete on public.friendships, public.shares, public.note_comments to authenticated;
revoke update on public.friendships from authenticated;
grant update (status) on public.friendships to authenticated;
revoke all on public.profiles, public.friendships, public.shares, public.note_comments from anon;
revoke all on function public.is_friend(uuid) from public, anon;
grant execute on function public.is_friend(uuid) to authenticated;

-- Delete the signed-in account and everything tied to it (profile, friendships, shares, comments,
-- highlights and notes all cascade from auth.users).
create or replace function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
