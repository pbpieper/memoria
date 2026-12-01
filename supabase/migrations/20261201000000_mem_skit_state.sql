-- Per-text notes and Study Guide progress, so they follow a signed-in person across devices.
-- New Memoria-only table; nothing existing changes. The app still keeps a copy on the device.

create table if not exists public.mem_skit_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skit_id text not null,
  notes text not null default '' check (char_length(notes) <= 20000),
  guide jsonb not null default '{}'::jsonb check (jsonb_typeof(guide) = 'object'),
  study_start date,
  updated_at timestamptz not null default now(),
  primary key (user_id, skit_id)
);

alter table public.mem_skit_state enable row level security;

-- Signed-in people read, add and change only their own rows. No deleting from the app.
revoke all on public.mem_skit_state from anon, authenticated;
grant select, insert, update on public.mem_skit_state to authenticated;

create policy "mem_skit_state: read own" on public.mem_skit_state
  for select to authenticated using (user_id = (select auth.uid()));

create policy "mem_skit_state: add own" on public.mem_skit_state
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "mem_skit_state: change own" on public.mem_skit_state
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Switch off syncing (keeps every row; the app falls back to the device copy):
--   revoke insert, update on public.mem_skit_state from authenticated;
-- Switch back on:
--   grant insert, update on public.mem_skit_state to authenticated;
-- Remove completely (DELETES SYNCED NOTES, ask Patrick first):
--   drop table public.mem_skit_state;
