-- Client-callable RPCs. All checks are server-side; the client cannot change points, orders or roles directly.
-- Keep financial history when an account is deleted.
alter table payment_orders alter column user_id drop not null;
alter table payment_orders drop constraint if exists payment_orders_user_id_fkey;
alter table payment_orders add constraint payment_orders_user_id_fkey foreign key (user_id) references profiles(id) on delete set null;
alter table points_transactions alter column user_id drop not null;
alter table points_transactions drop constraint if exists points_transactions_user_id_fkey;
alter table points_transactions add constraint points_transactions_user_id_fkey foreign key (user_id) references profiles(id) on delete set null;
alter table user_subscriptions alter column user_id drop not null;
alter table user_subscriptions drop constraint if exists user_subscriptions_user_id_fkey;
alter table user_subscriptions add constraint user_subscriptions_user_id_fkey foreign key (user_id) references profiles(id) on delete set null;

create or replace function claim_daily_me() returns jsonb language sql security definer set search_path=public as $$ select claim_daily(auth.uid()) $$;

create or replace function submit_order(p_kind text, p_ref int, p_txn text) returns bigint language plpgsql security definer set search_path=public as $$
declare ps payment_settings; pk point_packages; pl subscription_plans; amt numeric; pts int; oid bigint; st text; begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select status into st from profiles where id=auth.uid();
  if st<>'active' then raise exception 'account suspended'; end if;
  select * into ps from payment_settings where id=1;
  if not ps.enabled or coalesce(ps.wallet_number,'')='' then raise exception 'payments are disabled'; end if;
  p_txn := trim(p_txn);
  if length(p_txn)<6 or length(p_txn)>40 then raise exception 'invalid transaction number'; end if;
  if (select count(*) from payment_orders where user_id=auth.uid() and status='pending')>=3 then raise exception 'too many pending orders'; end if;
  if p_kind='points' then
    select * into pk from point_packages where id=p_ref and active; if not found then raise exception 'package not found'; end if;
    amt := round(pk.price_egp*(1-pk.discount_pct/100),2); pts := pk.points;
    insert into payment_orders(user_id,kind,package_id,points,amount_egp,txn_number) values(auth.uid(),'points',pk.id,pts,amt,p_txn) returning id into oid;
  elsif p_kind='plan' then
    select * into pl from subscription_plans where id=p_ref and status='active'; if not found then raise exception 'plan not found'; end if;
    amt := round(pl.price_egp*(1-pl.discount_pct/100),2);
    insert into payment_orders(user_id,kind,plan_id,amount_egp,txn_number) values(auth.uid(),'plan',pl.id,amt,p_txn) returning id into oid;
  else raise exception 'bad kind'; end if;
  insert into activity_logs(actor,action,detail) values(auth.uid(),'payment_order',jsonb_build_object('order',oid,'amount',amt));
  return oid;
end $$;

create or replace function admin_review_order(p_order bigint, p_approve boolean, p_reason text) returns void language sql security definer set search_path=public as $$
  select review_order(auth.uid(), p_order, p_approve, p_reason) $$;

create or replace function admin_adjust_points(p_user uuid, p_delta int, p_note text) returns int language plpgsql security definer set search_path=public as $$
declare nb int; begin
  if not has_role(array['owner','admin']) then raise exception 'not allowed'; end if;
  nb := apply_points(p_user,p_delta,'admin',null,p_note);
  insert into activity_logs(actor,target,action,detail) values(auth.uid(),p_user,'points_admin',jsonb_build_object('delta',p_delta,'note',p_note));
  return nb; end $$;

create or replace function admin_set_status(p_user uuid, p_status text, p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not has_role(array['owner','admin']) then raise exception 'not allowed'; end if;
  if exists(select 1 from admin_roles where user_id=p_user) then raise exception 'cannot suspend an admin'; end if;
  if p_status not in ('active','suspended') then raise exception 'bad status'; end if;
  update profiles set status=p_status, suspend_reason=case when p_status='suspended' then p_reason else null end where id=p_user;
  insert into activity_logs(actor,target,action,detail) values(auth.uid(),p_user,case when p_status='suspended' then 'account_suspended' else 'account_reactivated' end,jsonb_build_object('reason',p_reason));
end $$;

create or replace function admin_find_user(p_public_id text) returns setof profiles language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query select * from profiles where public_id=p_public_id or lower(email)=lower(p_public_id) limit 5; end $$;

create or replace function admin_stats() returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
   'users',(select count(*) from profiles),
   'stories',(select count(*) from stories),
   'pending_orders',(select count(*) from payment_orders where status='pending'),
   'approved_egp',(select coalesce(sum(amount_egp),0) from payment_orders where status='approved'),
   'active_subs',(select count(*) from user_subscriptions where status='active' and ends_at>now())); end $$;

create or replace function delete_my_account() returns void language plpgsql security definer set search_path=public as $$
begin
  if exists(select 1 from admin_roles where user_id=auth.uid() and role='owner') then raise exception 'owner account cannot be deleted here'; end if;
  insert into activity_logs(actor,action) values(auth.uid(),'account_deleted');
  delete from auth.users where id=auth.uid(); end $$;

-- Audit triggers for admin edits.
create or replace function log_admin_edit() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into activity_logs(actor,action,detail) values(auth.uid(),
    case tg_table_name when 'payment_settings' then 'payment_settings_edit' when 'point_packages' then 'package_edit' else 'plan_edit' end,
    jsonb_build_object('op',tg_op)); return coalesce(new,old); end $$;
drop trigger if exists t_log_ps on payment_settings; create trigger t_log_ps after update on payment_settings for each row execute function log_admin_edit();
drop trigger if exists t_log_pk on point_packages; create trigger t_log_pk after insert or update or delete on point_packages for each row execute function log_admin_edit();
drop trigger if exists t_log_pl on subscription_plans; create trigger t_log_pl after insert or update or delete on subscription_plans for each row execute function log_admin_edit();

-- Expose only what the app needs.
revoke all on function claim_daily_me(), submit_order(text,int,text), admin_review_order(bigint,boolean,text), admin_adjust_points(uuid,int,text),
 admin_set_status(uuid,text,text), admin_find_user(text), admin_stats(), delete_my_account() from public, anon;
grant execute on function claim_daily_me(), submit_order(text,int,text), admin_review_order(bigint,boolean,text), admin_adjust_points(uuid,int,text),
 admin_set_status(uuid,text,text), admin_find_user(text), admin_stats(), delete_my_account() to authenticated;
-- Admin write access for support tables is handled by the RLS policies in schema.sql. Admins may read all orders; clients cannot insert them directly.
