-- Demo workspace seed for SupportFlow.
-- Run once in Supabase SQL Editor after applying all migrations.
-- Public demo credentials: username "user", password "supportflow".
-- All records below are fictional presentation data.

do $$
declare
  demo_user uuid := '10000000-0000-4000-8000-000000000001';
  agent_one uuid := '10000000-0000-4000-8000-000000000002';
  agent_two uuid := '10000000-0000-4000-8000-000000000003';
  agent_three uuid := '10000000-0000-4000-8000-000000000004';
begin
  insert into auth.users (
    instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
    confirmation_token,recovery_token,email_change_token_new,email_change
  ) values
  ('00000000-0000-0000-0000-000000000000',demo_user,'authenticated','authenticated',
   'user@demo.supportflow.local',extensions.crypt('supportflow',extensions.gen_salt('bf')),now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Alex Morgan","organization_name":"SupportFlow Demo"}'::jsonb,now(),now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000',agent_one,'authenticated','authenticated',
   'olivia@demo.supportflow.local',extensions.crypt(extensions.gen_random_uuid()::text,extensions.gen_salt('bf')),now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Olivia Chen","organization_name":"Demo Agent"}'::jsonb,now(),now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000',agent_two,'authenticated','authenticated',
   'noah@demo.supportflow.local',extensions.crypt(extensions.gen_random_uuid()::text,extensions.gen_salt('bf')),now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Noah Williams","organization_name":"Demo Agent"}'::jsonb,now(),now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000',agent_three,'authenticated','authenticated',
   'mia@demo.supportflow.local',extensions.crypt(extensions.gen_random_uuid()::text,extensions.gen_salt('bf')),now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Mia Patel","organization_name":"Demo Agent"}'::jsonb,now(),now(),'','','','')
  on conflict (id) do update set encrypted_password=excluded.encrypted_password,email_confirmed_at=now();

  insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
  values
   (demo_user::text,demo_user,jsonb_build_object('sub',demo_user::text,'email','user@demo.supportflow.local'),'email',now(),now(),now()),
   (agent_one::text,agent_one,jsonb_build_object('sub',agent_one::text,'email','olivia@demo.supportflow.local'),'email',now(),now(),now()),
   (agent_two::text,agent_two,jsonb_build_object('sub',agent_two::text,'email','noah@demo.supportflow.local'),'email',now(),now(),now()),
   (agent_three::text,agent_three,jsonb_build_object('sub',agent_three::text,'email','mia@demo.supportflow.local'),'email',now(),now(),now())
  on conflict do nothing;

  update public.profiles set onboarding_completed=true where id in (demo_user,agent_one,agent_two,agent_three);

  -- Attach the three presentation teammates to the demo organization.
  insert into public.organization_members(organization_id,user_id,role)
  select id, agent_one, 'agent' from public.organizations where created_by=demo_user and name='SupportFlow Demo'
  on conflict do nothing;
  insert into public.organization_members(organization_id,user_id,role)
  select id, agent_two, 'agent' from public.organizations where created_by=demo_user and name='SupportFlow Demo'
  on conflict do nothing;
  insert into public.organization_members(organization_id,user_id,role)
  select id, agent_three, 'agent' from public.organizations where created_by=demo_user and name='SupportFlow Demo'
  on conflict do nothing;

  insert into public.customers(organization_id,name,email,company,plan)
  select o.id,v.name,v.email,v.company,v.plan
  from public.organizations o
  cross join (values
    ('Sophie Turner','sophie@example.test','Northstar Studio','Growth'),
    ('Daniel Kim','daniel@example.test','Vertex Labs','Pro'),
    ('Emma Wilson','emma@example.test','Brightside Co.','Starter'),
    ('Lucas Brown','lucas@example.test','Orbit Digital','Growth'),
    ('Amelia Garcia','amelia@example.test','Fieldwork','Pro'),
    ('Ethan Davis','ethan@example.test','Monarch Apps','Starter')
  ) as v(name,email,company,plan)
  where o.created_by=demo_user and o.name='SupportFlow Demo'
  on conflict (organization_id,email) do update set name=excluded.name,company=excluded.company,plan=excluded.plan;

  insert into public.tickets(organization_id,customer_id,assignee_id,subject,status,priority,category,created_by)
  select o.id,c.id,v.assignee,v.subject,v.status::public.ticket_status,v.priority::public.ticket_priority,v.category,demo_user
  from public.organizations o
  join (values
    ('sophie@example.test',agent_one,'Не удаётся войти после смены пароля','open','urgent','Авторизация'),
    ('daniel@example.test',agent_two,'Нужна помощь с настройкой интеграции','in_progress','high','Интеграции'),
    ('emma@example.test',agent_three,'Как добавить нового сотрудника?','waiting','normal','Команда'),
    ('lucas@example.test',agent_one,'Не отображается история обращений','open','high','Интерфейс'),
    ('amelia@example.test',agent_two,'Вопрос по тарифу и оплате','resolved','low','Оплата'),
    ('ethan@example.test',agent_three,'Ошибка при импорте CSV-файла','in_progress','urgent','Импорт'),
    ('sophie@example.test',agent_one,'Можно ли изменить адрес уведомлений?','open','normal','Уведомления')
  ) as v(email,assignee,subject,status,priority,category) on true
  join public.customers c on c.organization_id=o.id and c.email=v.email
  where o.created_by=demo_user and o.name='SupportFlow Demo'
    and not exists (
      select 1 from public.tickets t
      where t.organization_id=o.id and t.subject=v.subject
    );

  insert into public.ticket_messages(organization_id,ticket_id,author_id,body,is_internal)
  select t.organization_id,t.id,demo_user,'Здравствуйте! Спасибо за обращение. Уже разбираемся и скоро вернёмся с ответом.',false
  from public.tickets t
  join public.organizations o on o.id=t.organization_id
  where o.created_by=demo_user and o.name='SupportFlow Demo'
    and not exists(select 1 from public.ticket_messages m where m.ticket_id=t.id);
end $$;
