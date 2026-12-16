create or replace function public.generate_character_public_id()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', floor(random() * 62 + 1)::int, 1), '')
  from generate_series(1, 20);
$$;

alter table public.characters
  add column public_id text not null unique default public.generate_character_public_id();

create or replace function public.get_public_character(p_public_id text)
returns table(public_id text, system_slug text, name text, character_data jsonb, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.public_id, c.system_slug, c.name, c.character_data, c.updated_at
  from public.characters c
  where c.public_id = p_public_id;
$$;

revoke all on function public.generate_character_public_id() from public, anon, authenticated;
revoke all on function public.get_public_character(text) from public;
grant execute on function public.get_public_character(text) to anon, authenticated;