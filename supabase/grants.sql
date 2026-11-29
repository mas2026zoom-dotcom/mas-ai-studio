-- Run after schema.sql and rpc.sql. New Supabase projects do not auto-grant table access.
-- RLS policies and column-level grants still decide what each role can do.
grant usage on schema public to anon, authenticated, service_role;
grant select on admin_roles, profiles, points_transactions, activity_logs, point_packages, subscription_plans, user_subscriptions, payment_settings, payment_orders, system_settings, stories to authenticated;
grant select on point_packages, subscription_plans, payment_settings, system_settings to anon;
grant select, insert, update, delete on projects, characters, scenes to authenticated;
grant delete on stories to authenticated;
grant insert, update, delete on point_packages, subscription_plans to authenticated;
grant update on payment_settings to authenticated;
grant insert, update, delete on system_settings to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on function claim_daily_me(), submit_order(text,int,text), admin_review_order(bigint,boolean,text), admin_adjust_points(uuid,int,text), admin_set_status(uuid,text,text), admin_find_user(text), admin_stats(), delete_my_account(), is_admin(), has_role(text[]) to authenticated;
revoke execute on function claim_daily_me(), submit_order(text,int,text), admin_review_order(bigint,boolean,text), admin_adjust_points(uuid,int,text), admin_set_status(uuid,text,text), admin_find_user(text), admin_stats(), delete_my_account() from anon, public;

-- Clients may only read admin_roles (RLS limits rows). Remove the default extras; roles are managed by hand as the owner.
revoke insert, update, delete, truncate, references, trigger on admin_roles from anon, authenticated;
