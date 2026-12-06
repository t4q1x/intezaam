-- INTEZAAM demo analytics data: ~12 months of backdated orders so dashboards and charts can be demonstrated.
-- Everything created here has is_demo = true (events, payments) or a DEMO- reference, and demo customers use
-- @intezaam.test emails with no password (they cannot sign in). Remove it all with supabase/seed/demo_cleanup.sql.
-- Run in the Supabase SQL editor (as the postgres role). Safe to re-run: it clears previous demo orders first.
do $$
declare
  v_customers uuid[] := '{}'; v_uid uuid; v_names text[] := array['Sana Malik','Hamza Qureshi','Ayesha Siddiqui','Bilal Chaudhry','Mahnoor Iqbal','Usman Tariq','Fatima Zahra','Ahmed Raza','Zainab Hussain','Omar Farooq'];
  v_vendors uuid[]; v_cat_ids uuid[]; v_cat_names text[];
  v_cities text[] := array['Lahore','Lahore','Lahore','Karachi','Karachi','Islamabad','Rawalpindi','Faisalabad','Multan','Sialkot'];
  v_methods public.payment_method[] := array['bank_transfer','bank_transfer','jazzcash','easypaisa','cash']::public.payment_method[];
  v_month int; v_n int; i int; v_seq int := 0;
  v_ev uuid; v_quote uuid; v_comm uuid; v_vendor uuid; v_cust uuid; v_cat int;
  v_conf timestamptz; v_date date; v_guests int; v_final numeric; v_kind text; v_svc record; v_code text; v_paid numeric;
begin
  perform set_config('intezaam.internal', 'on', true);
  perform setseed(0.4242);

  -- previous demo orders (re-run safety)
  delete from public.vendor_payouts where event_id in (select id from public.events where is_demo);
  delete from public.platform_commissions where event_id in (select id from public.events where is_demo);
  delete from public.payments where event_id in (select id from public.events where is_demo);
  delete from public.events where is_demo;

  -- demo customers (no password: cannot sign in)
  for i in 1..array_length(v_names, 1) loop
    select id into v_uid from auth.users where email = 'demo.customer' || i || '@intezaam.test';
    if v_uid is null then
      v_uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', 'demo.customer' || i || '@intezaam.test', '', now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_names[i] || ' (Demo)', 'city', v_cities[1 + (i % 10)]),
        now() - interval '13 months', now(), '', '', '', '', '', '', '', '');
    end if;
    v_customers := v_customers || v_uid;
  end loop;

  select array_agg(id order by business_name) into v_vendors from public.vendors where is_demo and status = 'approved';
  select array_agg(id order by sort_order), array_agg(name order by sort_order) into v_cat_ids, v_cat_names from public.event_categories where is_active;

  for v_month in 0..11 loop
    v_n := 3 + (v_month * 2) / 3 + floor(random() * 3)::int;   -- gentle growth over the year
    if v_month = 11 then v_n := greatest(1, round(v_n * extract(day from now()) / 30.0)::int); end if;  -- current month is only partly over
    for i in 1..v_n loop
      v_seq := v_seq + 1;
      v_conf := date_trunc('month', now()) - make_interval(months => 11 - v_month) + make_interval(days => floor(random() * 27)::int, hours => 9 + floor(random() * 10)::int);
      if v_conf > now() - interval '1 day' then v_conf := now() - make_interval(days => 1 + floor(random() * 5)::int); end if;
      v_kind := case when random() < 0.07 then 'cancelled' when v_month >= 10 and random() < 0.45 then 'confirmed' else 'completed' end;
      v_date := (v_conf + make_interval(days => 10 + floor(random() * 30)::int))::date;
      if v_kind = 'completed' and v_date >= current_date then v_date := current_date - 1 - floor(random() * 3)::int; end if;
      if v_kind = 'confirmed' and v_date < current_date then v_date := current_date + 5 + floor(random() * 40)::int; end if;
      v_cat := 1 + floor(random() * array_length(v_cat_ids, 1))::int;
      v_cust := v_customers[1 + floor(random() * array_length(v_customers, 1))::int];
      v_vendor := v_vendors[1 + floor(power(random(), 1.4) * array_length(v_vendors, 1))::int];
      v_guests := (50 + floor(random() * 300)::int) / 10 * 10;
      v_code := 'DEMO-' || lpad(v_seq::text, 4, '0');

      insert into public.events (order_code, customer_id, event_category_id, title, event_date, city, venue_address, guest_count, budget,
                                 status, payment_status, is_demo, submitted_at, created_at, cancel_reason)
      values (v_code, v_cust, v_cat_ids[v_cat], v_cat_names[v_cat] || ' (Demo)', v_date, v_cities[1 + floor(random() * 10)::int],
              'Demo venue', v_guests, null, 'submitted', 'unpaid', true, v_conf - interval '6 days', v_conf - interval '6 days',
              case when v_kind = 'cancelled' then 'Demo: customer changed plans' end)
      returning id into v_ev;

      -- 3 to 6 catalog services; prices are snapshotted from the catalog by trigger
      for v_svc in select s.id, s.name, s.unit_price, s.pricing_unit, c.slug from public.services s join public.service_categories c on c.id = s.category_id where s.is_available order by random() limit 3 + floor(random() * 4)::int loop
        insert into public.event_items (event_id, service_id, service_name, category_slug, pricing_unit, quantity, unit_price)
        values (v_ev, v_svc.id, v_svc.name, v_svc.slug, v_svc.pricing_unit,
          case v_svc.pricing_unit when 'per_person' then v_guests when 'per_item' then greatest(2, (v_guests * (0.2 + random() * 0.8))::int)
            when 'per_hour' then 3 + floor(random() * 4)::int when 'per_sqft' then 400 + floor(random() * 800)::int else 1 end, v_svc.unit_price);
      end loop;

      select round(estimated_total * (0.92 + random() * 0.16) / 500) * 500 into v_final from public.events where id = v_ev;
      v_final := greatest(v_final, 500);

      insert into public.vendor_assignments (event_id, vendor_id, status, created_at)
      values (v_ev, v_vendor, case when v_kind = 'cancelled' then 'quoted' else 'selected' end::public.assignment_status, v_conf - interval '5 days');
      insert into public.vendor_quotes (event_id, vendor_id, status, total_amount, completion_time, notes, created_at, updated_at)
      values (v_ev, v_vendor, case when v_kind = 'cancelled' then 'rejected' else 'approved' end::public.quote_status, v_final,
              'Setup 4 hours before the event', 'Demo quotation', v_conf - interval '3 days', v_conf - interval '3 days')
      returning id into v_quote;

      if v_kind = 'cancelled' then
        update public.events set status = 'cancelled' where id = v_ev;
        continue;
      end if;

      update public.events set selected_quote_id = v_quote, final_amount = v_final, status = v_kind::public.event_status,
        confirmed_at = v_conf, completed_at = case when v_kind = 'completed' then v_date + time '23:00' end
      where id = v_ev;

      insert into public.platform_commissions (event_id, vendor_id, quote_id, gross_amount, status, created_at, updated_at)
      values (v_ev, v_vendor, v_quote, v_final, case when v_kind = 'completed' then 'earned' else 'pending' end::public.commission_status, v_conf, v_conf)
      returning id into v_comm;

      -- verified demo payments: completed orders paid in full (advance + balance); upcoming ones paid 30% advance
      v_paid := round(v_final * 0.3 / 100) * 100;
      insert into public.payments (event_id, amount, method, reference, status, notes, is_demo, paid_at, verified_at, created_at)
      values (v_ev, v_paid, v_methods[1 + floor(random() * 5)::int], 'DEMO-' || v_code || '-1', 'verified', 'Demo advance payment', true, v_conf + interval '1 day', v_conf + interval '2 days', v_conf + interval '1 day');
      if v_kind = 'completed' then
        insert into public.payments (event_id, amount, method, reference, status, notes, is_demo, paid_at, verified_at, created_at)
        values (v_ev, v_final - v_paid, v_methods[1 + floor(random() * 5)::int], 'DEMO-' || v_code || '-2', 'verified', 'Demo balance payment', true,
                v_date - interval '2 days', v_date - interval '1 day', v_date - interval '2 days');
      end if;
      update public.events set payment_status = case when v_kind = 'completed' then 'paid' else 'partially_paid' end::public.payment_state where id = v_ev;

      insert into public.vendor_payouts (event_id, vendor_id, commission_id, amount, status, method, reference, notes, paid_at, created_at, updated_at)
      select v_ev, v_vendor, v_comm, c.vendor_share,
             case when v_kind = 'completed' then 'paid' else 'pending' end::public.payout_status,
             case when v_kind = 'completed' then 'bank_transfer'::public.payment_method end,
             case when v_kind = 'completed' then 'DEMO-PAYOUT-' || v_code end, 'Demo payout',
             case when v_kind = 'completed' then v_date + interval '3 days' end, v_conf, v_conf
      from public.platform_commissions c where c.id = v_comm;

      if v_kind = 'completed' and random() < 0.6 then
        insert into public.reviews (event_id, customer_id, vendor_id, rating, comment, created_at)
        values (v_ev, v_cust, v_vendor, case when random() < 0.7 then 5 else 4 end,
                (array['Beautiful setup, guests loved it. (Demo review)','Food was excellent and on time. (Demo review)','Very professional team. (Demo review)', null])[1 + floor(random() * 4)::int],
                v_date + interval '4 days');
      end if;
    end loop;
  end loop;

  -- keep created_at in the past (set_updated_at only touches updated_at)
  update public.events set created_at = coalesce(submitted_at, created_at) where is_demo;
end $$;
