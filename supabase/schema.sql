-- MAS AI Prompt Studio: schema, RLS, server-side functions. Run once in the Supabase SQL editor.
create extension if not exists pgcrypto;

-- ===== Roles =====
create table if not exists admin_roles(
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'admin' check (role in ('owner','admin','support')),
  created_at timestamptz default now()
);
create or replace function is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from admin_roles where user_id=auth.uid()) $$;
create or replace function has_role(r text[]) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from admin_roles where user_id=auth.uid() and role=any(r)) $$;

-- ===== Profiles =====
create table if not exists profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  public_id char(12) unique not null,
  email text,
  display_name text,
  points int not null default 0 check (points>=0 and points<=1000),
  last_daily_claim timestamptz,
  status text not null default 'active' check (status in ('active','suspended')),
  suspend_reason text,
  created_at timestamptz default now()
);
create or replace function gen_public_id() returns char(12) language plpgsql as $$
declare v text; begin
  loop
    v := lpad((floor(random()*1e12))::bigint::text,12,'0');
    if left(v,1)='0' then v := '1'||substr(v,2); end if;
    exit when not exists(select 1 from profiles where public_id=v);
  end loop; return v; end $$;

-- ===== Points ledger =====
create table if not exists points_transactions(
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  delta int not null,
  balance_after int not null,
  reason text not null check (reason in ('signup','daily','story','payment','subscription','admin','refund')),
  ref text,
  note text,
  created_at timestamptz default now()
);
create index on points_transactions(user_id, created_at desc);

-- Only this function changes a balance. Clamps at 1000 and refuses to go below 0.
create or replace function apply_points(p_user uuid, p_delta int, p_reason text, p_ref text default null, p_note text default null)
returns int language plpgsql security definer set search_path=public as $$
declare cur int; nb int; applied int; begin
  select points into cur from profiles where id=p_user for update;
  if cur is null then raise exception 'user not found'; end if;
  nb := least(1000, cur + p_delta);
  if nb < 0 then raise exception 'insufficient points'; end if;
  applied := nb - cur;
  update profiles set points=nb where id=p_user;
  insert into points_transactions(user_id,delta,balance_after,reason,ref,note) values(p_user,applied,nb,p_reason,p_ref,p_note);
  return nb; end $$;
revoke all on function apply_points(uuid,int,text,text,text) from public, anon, authenticated;

-- Signup: profile and 50 free points. This trigger NEVER grants a role.
-- To make someone owner/admin, insert their row by hand (SQL editor) using their
-- verified auth.users id, never an email string, e.g.:
--   insert into admin_roles(user_id,email,role)
--   select id,email,'owner' from auth.users where id='<verified-user-uuid>' and email_confirmed_at is not null;
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id,public_id,email,display_name,points) values(new.id,gen_public_id(),new.email,split_part(new.email,'@',1),0);
  perform apply_points(new.id,50,'signup',null,'Welcome bonus');
  insert into activity_logs(actor,action,detail) values(new.id,'register',jsonb_build_object('email',new.email));
  return new; end $$;

-- ===== Logs =====
create table if not exists activity_logs(
  id bigserial primary key,
  actor uuid, target uuid,
  action text not null,
  detail jsonb default '{}',
  created_at timestamptz default now()
);
create index on activity_logs(created_at);
create index on activity_logs(action);

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ===== Projects / stories / scenes / characters =====
create table if not exists projects(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null default 'مشروع بدون عنوان',
  folder text,
  archived boolean default false,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists stories(
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  idea text not null,
  genres text[] not null default '{}' check (cardinality(genres)<=3),
  minutes int not null default 1 check (minutes between 1 and 5),
  aspect text not null default '9:16' check (aspect in ('9:16','16:9')),
  visual_style text,
  details text,
  summary text,
  status text not null default 'draft' check (status in ('draft','generating','ready','failed')),
  points_charged int not null default 0,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists characters(
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null, age text, look text, hair_color text, eye_color text, clothes text,
  personality text, voice text, fixed_traits text, base_prompt text,
  position int default 0
);
create table if not exists scenes(
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  idx int not null,
  duration_s int not null default 5,
  description text, image_prompt text, animation_prompt text,
  dialogue text, voice_over text, sfx text,
  camera_angle text, lighting text, camera_movement text,
  updated_at timestamptz default now(),
  unique(story_id, idx)
);

-- ===== Packages / plans / subscriptions =====
create table if not exists point_packages(
  id serial primary key,
  points int not null check (points>0),
  price_egp numeric(10,2) not null check (price_egp>=0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  active boolean default true, sort int default 0
);
insert into point_packages(points,price_egp,sort) values (100,50,1),(150,80,2),(200,100,3) on conflict do nothing;

create table if not exists subscription_plans(
  id serial primary key,
  name text not null, description text,
  price_egp numeric(10,2) not null check (price_egp>=0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  duration_days int not null check (duration_days>0),
  included_points int not null default 0,
  image_count int not null default 0, video_count int not null default 0,
  features jsonb not null default '[]',
  status text not null default 'active' check (status in ('active','hidden','disabled')),
  sort int default 0
);
create table if not exists user_subscriptions(
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  plan_id int references subscription_plans(id),
  plan_name text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active','replaced','expired','cancelled')),
  order_id bigint
);
create unique index if not exists one_active_sub on user_subscriptions(user_id) where status='active';

-- ===== Payments =====
create table if not exists payment_settings(
  id int primary key default 1 check (id=1),
  enabled boolean not null default false,
  wallet_number text, wallet_owner text,
  instructions_ar text default 'حوّل المبلغ إلى الرقم الموضّح ثم أدخل رقم العملية من رسالة التأكيد.',
  review_hours int not null default 12,
  review_message_ar text default 'جاري مراجعة طلبك. المدة المتوقعة {hours} ساعة.',
  success_text_ar text default 'تم تأكيد الدفع وإضافة رصيدك.',
  reject_prefix_ar text default 'تم رفض الطلب. السبب:',
  updated_at timestamptz default now()
);
insert into payment_settings(id) values(1) on conflict do nothing;

create table if not exists payment_orders(
  id bigserial primary key,
  user_id uuid not null references profiles(id),
  kind text not null check (kind in ('points','plan')),
  package_id int references point_packages(id),
  plan_id int references subscription_plans(id),
  points int, amount_egp numeric(10,2) not null,
  txn_number text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason text,
  reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz default now()
);
create unique index if not exists uniq_txn on payment_orders(txn_number) where status in ('pending','approved');

-- ===== System settings =====
create table if not exists system_settings(key text primary key, value jsonb not null, updated_at timestamptz default now());
insert into system_settings values
 ('story_cost', '5'),('daily_reward','30'),('signup_points','50'),('max_points','1000'),('log_retention_days','90')
on conflict do nothing;

-- ===== RPCs (called by Edge Functions with the service role, or by the client where safe) =====
create or replace function claim_daily(p_user uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare lc timestamptz; st text; nb int; begin
  select last_daily_claim,status into lc,st from profiles where id=p_user for update;
  if st<>'active' then raise exception 'suspended'; end if;
  if lc is not null and lc > now()-interval '24 hours' then
    return jsonb_build_object('ok',false,'next_at',lc+interval '24 hours'); end if;
  nb := apply_points(p_user,30,'daily');
  update profiles set last_daily_claim=now() where id=p_user;
  insert into activity_logs(actor,action,detail) values(p_user,'daily_reward',jsonb_build_object('balance',nb));
  return jsonb_build_object('ok',true,'balance',nb); end $$;
revoke all on function claim_daily(uuid) from public, anon, authenticated;

-- Review a payment order. Approve adds points or activates the plan (replacing any active one).
create or replace function review_order(p_admin uuid, p_order bigint, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare o payment_orders; pl subscription_plans; begin
  if not exists(select 1 from admin_roles where user_id=p_admin) then raise exception 'not admin'; end if;
  select * into o from payment_orders where id=p_order for update;
  if o.status<>'pending' then raise exception 'already reviewed'; end if;
  if not p_approve then
    if coalesce(trim(p_reason),'')='' then raise exception 'reason required'; end if;
    update payment_orders set status='rejected',reject_reason=p_reason,reviewed_by=p_admin,reviewed_at=now() where id=p_order;
  else
    if o.kind='points' then
      perform apply_points(o.user_id,o.points,'payment',p_order::text);
    else
      select * into pl from subscription_plans where id=o.plan_id;
      update user_subscriptions set status='replaced' where user_id=o.user_id and status='active';
      insert into user_subscriptions(user_id,plan_id,plan_name,ends_at,order_id) values(o.user_id,pl.id,pl.name,now()+make_interval(days=>pl.duration_days),p_order);
      if pl.included_points>0 then perform apply_points(o.user_id,pl.included_points,'subscription',p_order::text); end if;
    end if;
    update payment_orders set status='approved',reviewed_by=p_admin,reviewed_at=now() where id=p_order;
  end if;
  insert into activity_logs(actor,target,action,detail) values(p_admin,o.user_id,case when p_approve then 'payment_approved' else 'payment_rejected' end,jsonb_build_object('order',p_order,'reason',p_reason));
end $$;
revoke all on function review_order(uuid,bigint,boolean,text) from public, anon, authenticated;

-- Story charge: called by the Edge Function only AFTER Gemini returned a valid result, so failures cost nothing.
create or replace function charge_story(p_user uuid, p_story uuid) returns int language plpgsql security definer set search_path=public as $$
declare nb int; begin
  nb := apply_points(p_user,-5,'story',p_story::text);
  update stories set points_charged=5 where id=p_story;
  return nb; end $$;
revoke all on function charge_story(uuid,uuid) from public, anon, authenticated;

-- 90-day cleanup of operational logs only. Payments, subscriptions and points history are kept.
create or replace function purge_logs() returns void language sql security definer set search_path=public as $$
  delete from activity_logs where created_at < now()-interval '90 days' and action not in ('payment_approved','payment_rejected','payment_order','subscription','payment_settings_edit');
$$;
-- schedule (enable pg_cron in Database > Extensions first):
-- select cron.schedule('purge-logs','15 3 * * *','select purge_logs()');

-- ===== RLS =====
alter table admin_roles enable row level security;
alter table profiles enable row level security;
alter table points_transactions enable row level security;
alter table activity_logs enable row level security;
alter table projects enable row level security;
alter table stories enable row level security;
alter table characters enable row level security;
alter table scenes enable row level security;
alter table point_packages enable row level security;
alter table subscription_plans enable row level security;
alter table user_subscriptions enable row level security;
alter table payment_settings enable row level security;
alter table payment_orders enable row level security;
alter table system_settings enable row level security;

create policy admin_roles_self on admin_roles for select using (user_id=auth.uid() or is_admin());
create policy prof_self_read on profiles for select using (id=auth.uid() or is_admin());
create policy prof_self_name on profiles for update using (id=auth.uid()) with check (id=auth.uid());
-- Column-level lock: clients may only change display_name.
revoke update on profiles from authenticated;
grant update(display_name) on profiles to authenticated;
create policy pt_read on points_transactions for select using (user_id=auth.uid() or is_admin());
create policy logs_admin on activity_logs for select using (is_admin());
create policy proj_own on projects for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy proj_admin on projects for select using (is_admin());
create policy story_read on stories for select using (user_id=auth.uid() or is_admin());
create policy story_edit on stories for update using (user_id=auth.uid()) with check (user_id=auth.uid());
revoke update on stories from authenticated;
grant update(idea,genres,minutes,aspect,visual_style,details,summary) on stories to authenticated;
create policy story_del on stories for delete using (user_id=auth.uid());
create policy char_own on characters for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy scene_own on scenes for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy pkg_read on point_packages for select using (active or is_admin());
create policy pkg_admin on point_packages for all using (has_role(array['owner','admin'])) with check (has_role(array['owner','admin']));
create policy plan_read on subscription_plans for select using (status='active' or is_admin());
create policy plan_admin on subscription_plans for all using (has_role(array['owner','admin'])) with check (has_role(array['owner','admin']));
create policy sub_read on user_subscriptions for select using (user_id=auth.uid() or is_admin());
create policy pset_read on payment_settings for select using (true);
create policy pset_admin on payment_settings for update using (has_role(array['owner','admin'])) with check (has_role(array['owner','admin']));
create policy ord_read on payment_orders for select using (user_id=auth.uid() or is_admin());
create policy sys_read on system_settings for select using (true);
create policy sys_admin on system_settings for all using (has_role(array['owner'])) with check (has_role(array['owner']));
-- Inserts into stories, orders, profiles, logs, points: Edge Functions only (service role bypasses RLS).
