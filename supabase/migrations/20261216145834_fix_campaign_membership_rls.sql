create or replace function public.is_campaign_owner(p_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.campaigns c
    where c.id = p_campaign_id and c.owner_id = auth.uid()
  );
$$;

revoke all on function public.is_campaign_owner(uuid) from public, anon;
grant execute on function public.is_campaign_owner(uuid) to authenticated;

drop policy if exists campaign_members_select_self_or_owner on public.campaign_members;
create policy campaign_members_select_self_or_owner
  on public.campaign_members for select to authenticated
  using (auth.uid() = user_id or public.is_campaign_owner(campaign_id));