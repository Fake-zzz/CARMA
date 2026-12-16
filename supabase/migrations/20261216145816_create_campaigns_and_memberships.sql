create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  system_slug text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaign_members (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  member_role text not null check (member_role in ('Mestre', 'Jogador')),
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create index campaigns_owner_active_updated_idx
  on public.campaigns (owner_id, is_active, updated_at desc);
create index campaign_members_user_campaign_idx
  on public.campaign_members (user_id, campaign_id);

alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;

revoke all on table public.campaigns, public.campaign_members from anon, authenticated;
grant select, insert, update, delete on table public.campaigns to authenticated;
grant select on table public.campaign_members to authenticated;

create policy campaigns_select_participant
  on public.campaigns for select to authenticated
  using (
    auth.uid() = owner_id
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaigns.id and m.user_id = auth.uid()
    )
  );

create policy campaigns_insert_owner
  on public.campaigns for insert to authenticated
  with check (auth.uid() = owner_id);

create policy campaigns_update_owner
  on public.campaigns for update to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy campaigns_delete_owner
  on public.campaigns for delete to authenticated
  using (auth.uid() = owner_id);

create policy campaign_members_select_self_or_owner
  on public.campaign_members for select to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.campaigns c
      where c.id = campaign_members.campaign_id and c.owner_id = auth.uid()
    )
  );