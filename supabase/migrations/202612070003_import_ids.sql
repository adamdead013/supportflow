alter table public.tickets add column if not exists source_id text;
alter table public.tickets add constraint tickets_org_source_id_unique unique (organization_id,source_id);

-- Tenant identity and creator are immutable through the client API.
revoke update on public.tickets from authenticated;
grant update (subject,status,priority,assignee_id,customer_id,category) on public.tickets to authenticated;

-- Tenant ownership columns are immutable even for workspace admins.
revoke update on public.customers from authenticated;
grant update (name,email,company,plan) on public.customers to authenticated;
revoke update on public.organizations from authenticated;
grant update (name,settings) on public.organizations to authenticated;

create function public.remove_org_member(org_id uuid, member_id uuid) returns uuid language plpgsql set search_path=public
as $$
begin
  if not public.is_org_admin(org_id) then raise exception 'Administrator permission required'; end if;
  update public.tickets set assignee_id=null where organization_id=org_id and assignee_id=member_id;
  delete from public.organization_members where organization_id=org_id and user_id=member_id;
  if not found then raise exception 'Member not found in this organization'; end if;
  return member_id;
end $$;
revoke all on function public.remove_org_member(uuid,uuid) from public;
grant execute on function public.remove_org_member(uuid,uuid) to authenticated;
