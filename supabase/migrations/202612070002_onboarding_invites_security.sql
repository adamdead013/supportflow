-- Backfill users that existed before the profile/workspace trigger was installed.
insert into public.profiles(id, full_name)
select u.id, coalesce(u.raw_user_meta_data->>'full_name','') from auth.users u
on conflict (id) do nothing;

alter table public.profiles add column if not exists preferences jsonb not null default '{"email_notifications":true,"weekly_digest":true,"sound":false}'::jsonb;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists onboarding_completed boolean not null default true;
alter table public.organizations add column if not exists settings jsonb not null default '{"default_priority":"normal","timezone":"UTC"}'::jsonb;
update public.profiles p set email=u.email from auth.users u where p.id=u.id and p.email is distinct from u.email;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare org_id uuid; org_name text;
begin
 insert into public.profiles(id,email,full_name,onboarding_completed) values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',''),false) on conflict(id) do update set email=excluded.email;
 org_name:=coalesce(nullif(new.raw_user_meta_data->>'organization_name',''),'My workspace');
 if not exists(select 1 from public.organization_members where user_id=new.id) then
   insert into public.organizations(name,created_by) values(org_name,new.id) returning id into org_id;
   insert into public.organization_members(organization_id,user_id,role) values(org_id,new.id,'admin');
 end if;
 return new;
end $$;

create function public.sync_auth_profile() returns trigger language plpgsql security definer set search_path=public
as $$ begin update public.profiles set email=new.email, full_name=coalesce(new.raw_user_meta_data->>'full_name',full_name) where id=new.id; return new; end $$;
create trigger sync_profile_after_auth_update after update of email,raw_user_meta_data on auth.users for each row execute function public.sync_auth_profile();

do $$
declare user_row record; new_org uuid;
begin
  for user_row in select u.id, coalesce(nullif(u.raw_user_meta_data->>'organization_name',''),'My workspace') as org_name from auth.users u
    where not exists (select 1 from public.organization_members m where m.user_id=u.id)
  loop
    insert into public.organizations(name,created_by) values(user_row.org_name,user_row.id) returning id into new_org;
    insert into public.organization_members(organization_id,user_id,role) values(new_org,user_row.id,'admin');
  end loop;
end $$;

-- Safe fallback for accounts that have no organization (e.g. imported users).
create function public.create_organization(org_name text) returns uuid language plpgsql security definer set search_path=public
as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists(select 1 from public.organization_members where user_id=auth.uid()) then raise exception 'User already belongs to a workspace'; end if;
  if length(trim(coalesce(org_name,''))) not between 1 and 120 then raise exception 'Workspace name must be 1 to 120 characters'; end if;
  insert into public.organizations(name,created_by) values(trim(org_name),auth.uid()) returning id into new_id;
  insert into public.organization_members(organization_id,user_id,role) values(new_id,auth.uid(),'admin');
  return new_id;
end $$;
revoke all on function public.create_organization(text) from public;
grant execute on function public.create_organization(text) to authenticated;

create function public.finish_onboarding() returns boolean language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.profiles set onboarding_completed=true where id=auth.uid();
  return found;
end $$;
revoke all on function public.finish_onboarding() from public;
grant execute on function public.finish_onboarding() to authenticated;

create function public.accept_invitation(invitation_token text) returns uuid language plpgsql security definer set search_path=public
as $$
declare invite public.invitations%rowtype; token_digest text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null) then raise exception 'Confirmed email required'; end if;
  token_digest := encode(extensions.digest(invitation_token,'sha256'),'hex');
  select * into invite from public.invitations where token_hash=token_digest for update;
  if not found or invite.accepted_at is not null or invite.expires_at <= now() then raise exception 'Invitation is invalid or expired'; end if;
  if lower(invite.email) <> lower(auth.jwt()->>'email') then raise exception 'Invitation email does not match your account'; end if;
  insert into public.organization_members(organization_id,user_id,role) values(invite.organization_id,auth.uid(),invite.role)
    on conflict (organization_id,user_id) do update set role=excluded.role;
  update public.invitations set accepted_at=now() where id=invite.id;
  return invite.organization_id;
end $$;
revoke all on function public.accept_invitation(text) from public;
grant execute on function public.accept_invitation(text) to authenticated;

create function public.create_ticket(org_id uuid, customer uuid, ticket_subject text, ticket_priority public.ticket_priority, ticket_category text, assigned_to uuid default null, first_message text default null, first_message_internal boolean default false) returns uuid language plpgsql set search_path=public
as $$
declare new_ticket uuid;
begin
  if not public.is_org_member(org_id) then raise exception 'Organization membership required'; end if;
  if assigned_to is not null and not exists(select 1 from public.organization_members where organization_id=org_id and user_id=assigned_to) then raise exception 'Assignee must be a member of this organization'; end if;
  insert into public.tickets(organization_id,customer_id,assignee_id,subject,priority,category,created_by)
    values(org_id,customer,assigned_to,trim(ticket_subject),ticket_priority,coalesce(nullif(trim(ticket_category),''),'Account'),auth.uid()) returning id into new_ticket;
  if nullif(trim(first_message),'') is not null then
    insert into public.ticket_messages(organization_id,ticket_id,author_id,body,is_internal) values(org_id,new_ticket,auth.uid(),trim(first_message),first_message_internal);
  end if;
  return new_ticket;
end $$;
revoke all on function public.create_ticket(uuid,uuid,text,public.ticket_priority,text,uuid,text,boolean) from public;
grant execute on function public.create_ticket(uuid,uuid,text,public.ticket_priority,text,uuid,text,boolean) to authenticated;

-- The Edge Function is the only writer for invitations. It validates the caller,
-- generates an opaque token, stores only its SHA-256 digest, then sends the email.
drop policy if exists "admins manage invites" on public.invitations;
create policy "admins read invites" on public.invitations for select to authenticated using(public.is_org_admin(organization_id));
revoke all on public.invitations from anon, authenticated;
grant select on public.invitations to authenticated;
grant all on public.invitations to service_role;

-- Only administrators can edit roles. Protect the last administrator from removal/demotion.
create function public.guard_last_admin() returns trigger language plpgsql security definer set search_path=public
as $$
begin
  if old.role='admin' and (tg_op='DELETE' or new.role <> 'admin') and not exists (
    select 1 from public.organization_members m where m.organization_id=old.organization_id and m.user_id<>old.user_id and m.role='admin'
  ) then raise exception 'An organization must keep at least one administrator'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
create trigger protect_last_admin before update of role or delete on public.organization_members for each row execute function public.guard_last_admin();

-- Email addresses are populated only from auth.users; profile owners cannot edit them directly.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, preferences) on public.profiles to authenticated;
