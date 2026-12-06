-- Removes all demo analytics orders created by demo_analytics.sql (and their payments, commissions, payouts, reviews).
do $$ begin
  perform set_config('intezaam.internal', 'on', true);
  delete from public.vendor_payouts where event_id in (select id from public.events where is_demo);
  delete from public.platform_commissions where event_id in (select id from public.events where is_demo);
  delete from public.payments where event_id in (select id from public.events where is_demo);
  delete from public.events where is_demo;
  delete from auth.users where email like 'demo.customer%@intezaam.test';
end $$;
