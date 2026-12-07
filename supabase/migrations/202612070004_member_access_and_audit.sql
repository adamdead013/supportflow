-- Tighten already-deployed membership policies and role update privileges.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
alter extension pgcrypto set schema extensions;
alter table public.profiles add column if not exists onboarding_completed boolean not null default true;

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

create or replace function public.finish_onboarding() returns boolean language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.profiles set onboarding_completed=true where id=auth.uid();
  return found;
end $$;
revoke all on function public.finish_onboarding() from public;
grant execute on function public.finish_onboarding() to authenticated;

drop policy if exists "admins manage members" on public.organization_members;
drop policy if exists "admins update member roles" on public.organization_members;
create policy "admins update member roles" on public.organization_members
  for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));
revoke update on public.organization_members from authenticated;
grant update (role) on public.organization_members to authenticated;

-- User-authored messages always carry the caller's identity. Deleted Auth users
-- may still appear as null through the FK's ON DELETE SET NULL action.
drop policy if exists "members create messages" on public.ticket_messages;
create policy "members create messages" on public.ticket_messages
  for insert to authenticated
  with check (public.is_org_member(organization_id) and author_id=auth.uid());

-- Membership removal must delete a row despite the absence of a client DELETE
-- policy. The function performs its own administrator check and runs atomically.
create or replace function public.remove_org_member(org_id uuid, member_id uuid)
returns uuid language plpgsql security definer set search_path=public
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

-- Keep the invitation verifier compatible with projects where pgcrypto was
-- installed into Supabase's extensions schema before this migration ran.
create or replace function public.accept_invitation(invitation_token text) returns uuid language plpgsql security definer set search_path=public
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

-- Record edits to ticket fields alongside state, priority, and assignment changes.
create or replace function public.log_ticket_event() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if tg_op='INSERT' then
  insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,new_value) values(new.organization_id,new.id,auth.uid(),'created',to_jsonb(new)); return new;
 end if;
 if old.status is distinct from new.status then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'status',to_jsonb(old.status),to_jsonb(new.status)); end if;
 if old.priority is distinct from new.priority then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'priority',to_jsonb(old.priority),to_jsonb(new.priority)); end if;
 if old.assignee_id is distinct from new.assignee_id then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'assignee',to_jsonb(old.assignee_id),to_jsonb(new.assignee_id)); end if;
 if old.subject is distinct from new.subject then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'subject',to_jsonb(old.subject),to_jsonb(new.subject)); end if;
 if old.category is distinct from new.category then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'category',to_jsonb(old.category),to_jsonb(new.category)); end if;
 if old.customer_id is distinct from new.customer_id then insert into public.ticket_events(organization_id,ticket_id,actor_id,event_type,old_value,new_value) values(new.organization_id,new.id,auth.uid(),'customer',to_jsonb(old.customer_id),to_jsonb(new.customer_id)); end if;
 return new;
end $$;
