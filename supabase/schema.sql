-- Mantles: highlights and notes, synced per account.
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
