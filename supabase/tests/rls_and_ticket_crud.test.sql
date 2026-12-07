begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_user_meta_data)
values
  ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','sf-admin-a@example.test','',now(),now(),now(),'{}'),
  ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','sf-admin-b@example.test','',now(),now(),now(),'{}'),
  ('10000000-0000-4000-8000-000000000003','authenticated','authenticated','sf-agent-a@example.test','',now(),now(),now(),'{}');

insert into public.organization_members (organization_id,user_id,role)
select organization_id,'10000000-0000-4000-8000-000000000003','agent'
from public.organization_members where user_id='10000000-0000-4000-8000-000000000001';

insert into public.customers (organization_id,name,email)
select id,'Tenant A customer','tenant-a@example.test' from public.organizations where created_by='10000000-0000-4000-8000-000000000001';
insert into public.customers (organization_id,name,email)
select id,'Tenant B customer','tenant-b@example.test' from public.organizations where created_by='10000000-0000-4000-8000-000000000002';
insert into public.tickets (organization_id,customer_id,subject,created_by)
select c.organization_id,c.id,'Tenant B secret','10000000-0000-4000-8000-000000000002'
from public.customers c where c.email='tenant-b@example.test';

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","email":"sf-admin-a@example.test","email_confirmed_at":"2026-01-01T00:00:00Z"}',true);

select is((select count(*) from public.tickets where subject='Tenant B secret'),0::bigint,'organization A cannot read organization B tickets');
select is((select count(*) from public.customers where email='tenant-b@example.test'),0::bigint,'organization A cannot read organization B customers');
select throws_ok($$insert into public.customers(organization_id,name,email) select id,'forbidden','forbidden@example.test' from public.organizations where created_by='10000000-0000-4000-8000-000000000002'$$,'42501',null,'organization A cannot write into organization B');
select lives_ok($$select public.create_ticket((select id from public.organizations where created_by='10000000-0000-4000-8000-000000000001'),(select id from public.customers where email='tenant-a@example.test'),'Ticket CRUD test','normal','Account','10000000-0000-4000-8000-000000000001','first message',false)$$,'member can create a tenant-scoped ticket and message');
select is((select count(*) from public.ticket_messages m join public.tickets t on t.id=m.ticket_id where t.subject='Ticket CRUD test'),1::bigint,'ticket message persists separately');
update public.tickets set status='resolved' where subject='Ticket CRUD test';
select is((select count(*) from public.ticket_events e join public.tickets t on t.id=e.ticket_id where t.subject='Ticket CRUD test' and e.event_type='status'),1::bigint,'status change creates an audit event');
delete from public.tickets where subject='Ticket CRUD test';
select is((select count(*) from public.ticket_messages where body='first message'),0::bigint,'ticket deletion cascades conversation rows');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","email":"sf-agent-a@example.test","email_confirmed_at":"2026-01-01T00:00:00Z"}',true);
update public.organization_members set role='admin' where user_id='10000000-0000-4000-8000-000000000001';
select is((select role::text from public.organization_members where user_id='10000000-0000-4000-8000-000000000001' and organization_id=(select id from public.organizations where created_by='10000000-0000-4000-8000-000000000001')),'admin','agents cannot escalate another member role');
select throws_ok($$insert into public.organization_members(organization_id,user_id,role) select id,'10000000-0000-4000-8000-000000000002','agent' from public.organizations where created_by='10000000-0000-4000-8000-000000000001'$$,'42501',null,'membership cannot be added directly without invitation acceptance');

select * from finish();
rollback;
