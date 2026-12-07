create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
alter extension pgcrypto set schema extensions;

create type public.member_role as enum ('admin','agent');
create type public.ticket_status as enum ('open','in_progress','waiting','resolved');
create type public.ticket_priority as enum ('urgent','high','normal','low');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '', avatar_url text,
  onboarding_completed boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organizations (
  id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'agent', joined_at timestamptz not null default now(),
  primary key (organization_id,user_id)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, email text not null, company text not null default '', plan text not null default 'Starter',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id,email), unique (organization_id,id)
);
create table public.tickets (
  id uuid primary key default gen_random_uuid(), ticket_number bigint generated always as identity,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null, assignee_id uuid, subject text not null check (length(trim(subject)) between 1 and 500),
  status public.ticket_status not null default 'open', priority public.ticket_priority not null default 'normal',
  category text not null default 'Account', created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (organization_id,customer_id) references public.customers(organization_id,id),
  foreign key (organization_id,assignee_id) references public.organization_members(organization_id,user_id),
  unique (organization_id,ticket_number), unique (organization_id,id)
);
create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  ticket_id uuid not null, author_id uuid references auth.users(id) on delete set null,
  body text not null check (length(trim(body)) > 0), is_internal boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (organization_id,ticket_id) references public.tickets(organization_id,id) on delete cascade
);
create table public.ticket_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  ticket_id uuid not null, actor_id uuid references auth.users(id) on delete set null,
  event_type text not null, old_value jsonb, new_value jsonb, created_at timestamptz not null default now(),
  foreign key (organization_id,ticket_id) references public.tickets(organization_id,id) on delete cascade
);
create table public.invitations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null, role public.member_role not null default 'agent', token_hash text not null unique,
  invited_by uuid not null references auth.users(id), expires_at timestamptz not null default now()+interval '7 days',
  accepted_at timestamptz, created_at timestamptz not null default now(), unique (organization_id,email)
);

create index tickets_org_updated_idx on public.tickets(organization_id,updated_at desc);
create index tickets_org_status_idx on public.tickets(organization_id,status);
create index tickets_org_assignee_idx on public.tickets(organization_id,assignee_id);
create index tickets_search_idx on public.tickets using gin (to_tsvector('simple',subject));
create index messages_ticket_created_idx on public.ticket_messages(ticket_id,created_at);
create index events_ticket_created_idx on public.ticket_events(ticket_id,created_at desc);
create index customers_org_name_idx on public.customers(organization_id,name);
create index invitations_org_email_idx on public.invitations(organization_id,email);

create function public.is_org_member(org_id uuid) returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.organization_members where organization_id=org_id and user_id=auth.uid()) $$;
create function public.is_org_admin(org_id uuid) returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.organization_members where organization_id=org_id and user_id=auth.uid() and role='admin') $$;
revoke all on function public.is_org_member(uuid) from public;
revoke all on function public.is_org_admin(uuid) from public;
grant execute on function public.is_org_member(uuid),public.is_org_admin(uuid) to authenticated;

create function public.touch_updated_at() returns trigger language plpgsql set search_path=public as $$ begin new.updated_at=now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger organizations_touch before update on public.organizations for each row execute function public.touch_updated_at();
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
create trigger tickets_touch before update on public.tickets for each row execute function public.touch_updated_at();

create function public.log_ticket_event() returns trigger language plpgsql security definer set search_path=public as $$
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
create trigger ticket_event_log after insert or update on public.tickets for each row execute function public.log_ticket_event();

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare org_id uuid; org_name text;
begin
 insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''));
 org_name:=coalesce(nullif(new.raw_user_meta_data->>'organization_name',''),'My workspace');
 insert into public.organizations(name,created_by) values(org_name,new.id) returning id into org_id;
 insert into public.organization_members(organization_id,user_id,role) values(org_id,new.id,'admin');
 return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.customers enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_events enable row level security;
alter table public.invitations enable row level security;

create policy "profiles read in shared organizations" on public.profiles for select to authenticated using (id=auth.uid() or exists(select 1 from public.organization_members mine join public.organization_members theirs using(organization_id) where mine.user_id=auth.uid() and theirs.user_id=profiles.id));
create policy "profile update self" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy "org members read" on public.organizations for select to authenticated using(public.is_org_member(id));
create policy "org admins update" on public.organizations for update to authenticated using(public.is_org_admin(id)) with check(public.is_org_admin(id));
create policy "members read" on public.organization_members for select to authenticated using(public.is_org_member(organization_id));
-- Membership creation is restricted to invitation acceptance. Admins may
-- change roles through RLS; removal uses the atomic remove_org_member RPC.
create policy "admins update member roles" on public.organization_members for update to authenticated using(public.is_org_admin(organization_id)) with check(public.is_org_admin(organization_id));
revoke update on public.organization_members from authenticated;
grant update (role) on public.organization_members to authenticated;
create policy "customers read" on public.customers for select to authenticated using(public.is_org_member(organization_id));
create policy "members manage customers" on public.customers for all to authenticated using(public.is_org_member(organization_id)) with check(public.is_org_member(organization_id));
create policy "tickets read" on public.tickets for select to authenticated using(public.is_org_member(organization_id));
create policy "members create tickets" on public.tickets for insert to authenticated with check(public.is_org_member(organization_id) and created_by=auth.uid() and (assignee_id is null or exists(select 1 from public.organization_members where organization_id=tickets.organization_id and user_id=assignee_id)));
create policy "members update tickets" on public.tickets for update to authenticated using(public.is_org_member(organization_id)) with check(public.is_org_member(organization_id));
create policy "members delete tickets" on public.tickets for delete to authenticated using(public.is_org_member(organization_id));
create policy "messages read" on public.ticket_messages for select to authenticated using(public.is_org_member(organization_id) and (not is_internal or public.is_org_member(organization_id)));
create policy "members create messages" on public.ticket_messages for insert to authenticated with check(public.is_org_member(organization_id) and author_id=auth.uid());
create policy "members delete messages" on public.ticket_messages for delete to authenticated using(public.is_org_member(organization_id));
create policy "events read" on public.ticket_events for select to authenticated using(public.is_org_member(organization_id));
create policy "invites read" on public.invitations for select to authenticated using(public.is_org_admin(organization_id));
create policy "admins manage invites" on public.invitations for all to authenticated using(public.is_org_admin(organization_id)) with check(public.is_org_admin(organization_id));

-- Audit rows are written only by the SECURITY DEFINER ticket trigger, never by clients.
revoke insert, update, delete on public.ticket_events from authenticated;

alter publication supabase_realtime add table public.tickets,public.ticket_messages,public.ticket_events,public.profiles,public.organization_members;
