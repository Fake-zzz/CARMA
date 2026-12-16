create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  system_slug text not null,
  name text not null check (char_length(name) between 1 and 80),
  character_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists characters_owner_system_updated_idx
  on public.characters (owner_id, system_slug, updated_at desc);

alter table public.characters enable row level security;
revoke all on table public.characters from anon, authenticated;
grant select, insert, update, delete on table public.characters to authenticated;

drop policy if exists "Users can read their own characters" on public.characters;
create policy "Users can read their own characters"
  on public.characters for select to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Users can create their own characters" on public.characters;
create policy "Users can create their own characters"
  on public.characters for insert to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own characters" on public.characters;
create policy "Users can update their own characters"
  on public.characters for update to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users can delete their own characters" on public.characters;
create policy "Users can delete their own characters"
  on public.characters for delete to authenticated
  using (auth.uid() = owner_id);
