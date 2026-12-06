-- INTEZAAM: helper functions, triggers, RLS
-- ============ helpers ============
create or replace function public.has_role(_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = _role);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_vendor_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.vendors where user_id = auth.uid() and status = 'approved' limit 1;
$$;

create or replace function public.can_view_event(_event uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (select 1 from public.events e where e.id = _event and e.customer_id = auth.uid())
    or exists (
      select 1 from public.vendor_assignments va
      join public.vendors v on v.id = va.vendor_id
      where va.event_id = _event and v.user_id = auth.uid() and v.status = 'approved'
    );
$$;

create or replace function public.is_conversation_member(_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_members where conversation_id = _conv and user_id = auth.uid());
$$;

create or replace function public.shares_conversation_with(_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members a
    join public.conversation_members b on a.conversation_id = b.conversation_id
    where a.user_id = auth.uid() and b.user_id = _user
  );
$$;

create or replace function public.is_internal()
returns boolean language sql stable set search_path = '' as $$
  -- true inside workflow functions, or for trusted server roles (SQL editor / service role)
  select coalesce(current_setting('intezaam.internal', true), '') = 'on'
      or coalesce(auth.role(), '') not in ('authenticated', 'anon');
$$;

create or replace function public.notify(_user uuid, _type text, _title text, _body text, _link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link)
  select _user, _type, _title, _body, _link where _user is not null;
$$;

create or replace function public.notify_admins(_type text, _title text, _body text, _link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link)
  select user_id, _type, _title, _body, _link from public.user_roles where role = 'admin';
$$;

create or replace function public.log_audit(_action text, _entity text, _entity_id text, _details jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), _action, _entity, _entity_id, coalesce(_details, '{}'));
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','vendors','event_categories','services','events','vendor_assignments','vendor_quotes','platform_commissions','vendor_payouts']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ============ signup ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'signup_as', 'customer');
  v_name text := left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120);
  v_vendor uuid;
begin
  insert into public.profiles (id, full_name, email, phone, city)
  values (new.id, v_name, new.email, left(new.raw_user_meta_data->>'phone', 30), left(new.raw_user_meta_data->>'city', 80));

  if v_role = 'vendor' then
    insert into public.user_roles (user_id, role) values (new.id, 'vendor');
    -- link to an admin-created vendor profile with the same email, otherwise create a pending one
    select id into v_vendor from public.vendors where user_id is null and lower(email) = lower(new.email) limit 1;
    if v_vendor is not null then
      update public.vendors set user_id = new.id where id = v_vendor;
    else
      insert into public.vendors (user_id, business_name, city, phone, email, status)
      values (
        new.id,
        coalesce(nullif(left(new.raw_user_meta_data->>'business_name', 120), ''), nullif(v_name, ''), 'New vendor'),
        coalesce(nullif(left(new.raw_user_meta_data->>'city', 80), ''), 'Lahore'),
        left(new.raw_user_meta_data->>'phone', 30), new.email, 'pending');
      perform public.notify_admins('vendor_signup', 'New vendor registration',
        coalesce(nullif(new.raw_user_meta_data->>'business_name', ''), v_name) || ' is waiting for approval.', '/admin/vendors');
    end if;
  else
    insert into public.user_roles (user_id, role) values (new.id, 'customer');
    insert into public.customers (id) values (new.id);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Admins are created only from the SQL editor / service role:  select public.grant_admin('someone@example.com');
create or replace function public.grant_admin(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'No user with email %', p_email; end if;
  insert into public.user_roles (user_id, role) values (v_user, 'admin') on conflict do nothing;
end $$;
revoke all on function public.grant_admin(text) from public, anon, authenticated;

-- ============ guards ============
create or replace function public.guard_vendor_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_internal() and not public.is_admin() then
    if new.status is distinct from old.status or new.user_id is distinct from old.user_id or new.is_demo is distinct from old.is_demo then
      raise exception 'Only administrators can change vendor status';
    end if;
  end if;
  if new.status is distinct from old.status and new.user_id is not null then
    perform public.notify(new.user_id, 'vendor_status', 'Vendor account ' || new.status::text,
      case new.status when 'approved' then 'Your vendor account is approved. You can now receive event requests.'
                      when 'suspended' then 'Your vendor account has been suspended. Contact INTEZAAM support.'
                      else 'Your vendor account is pending review.' end, '/vendor');
    perform public.log_audit('vendor_status_changed', 'vendor', new.id::text, jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return new;
end $$;
create trigger vendors_guard before update on public.vendors for each row execute function public.guard_vendor_update();

create or replace function public.guard_event_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_internal() then raise exception 'Use submit_event_request to create events'; end if;
    if new.order_code is null or new.order_code = '' then
      new.order_code := 'INZ-' || to_char(now() at time zone 'Asia/Karachi', 'YY') || '-' || lpad(nextval('public.order_code_seq')::text, 5, '0');
    end if;
    return new;
  end if;
  if not public.is_internal() then
    if new.status is distinct from old.status
       or new.final_amount is distinct from old.final_amount
       or new.selected_quote_id is distinct from old.selected_quote_id
       or new.payment_status is distinct from old.payment_status
       or new.estimated_total is distinct from old.estimated_total
       or new.customer_id is distinct from old.customer_id
       or new.order_code is distinct from old.order_code then
      raise exception 'Status and financial fields can only be changed through workflow actions';
    end if;
  end if;
  return new;
end $$;
create trigger events_guard before insert or update on public.events for each row execute function public.guard_event_write();

-- order code is assigned in the guard; give the column a harmless default so inserts don't need it
alter table public.events alter column order_code set default '';

-- ============ totals ============
create or replace function public.recalc_event_total(_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('intezaam.internal', 'on', true);
  update public.events e set estimated_total =
    coalesce((select sum(line_total) from public.event_items where event_id = _event), 0)
    + coalesce((select sum(round(quantity * admin_unit_price, 2)) from public.custom_requirements
                where event_id = _event and status = 'priced' and admin_unit_price is not null), 0)
  where e.id = _event;
end $$;

create or replace function public.trg_recalc_event_total()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.recalc_event_total(coalesce(new.event_id, old.event_id));
  return null;
end $$;
create trigger event_items_recalc after insert or update or delete on public.event_items
for each row execute function public.trg_recalc_event_total();
create trigger custom_requirements_recalc after insert or update or delete on public.custom_requirements
for each row execute function public.trg_recalc_event_total();

-- Admin may edit event items (quantity / notes) but prices always come from the catalog snapshot
create or replace function public.guard_event_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_service record;
begin
  if public.is_internal() then return new; end if;
  if tg_op = 'INSERT' or new.service_id is distinct from old.service_id then
    select s.name, s.unit_price, s.pricing_unit, c.slug into v_service
    from public.services s join public.service_categories c on c.id = s.category_id where s.id = new.service_id;
    if not found then raise exception 'Unknown service'; end if;
    new.service_name := v_service.name; new.unit_price := v_service.unit_price;
    new.pricing_unit := v_service.pricing_unit; new.category_slug := v_service.slug;
  else
    new.unit_price := old.unit_price; new.service_name := old.service_name;
  end if;
  return new;
end $$;
create trigger event_items_guard before insert or update on public.event_items
for each row execute function public.guard_event_item();

-- ============ payments -> statuses ============
create or replace function public.recalc_payment_status(_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_final numeric; v_verified numeric; v_pending boolean; v_refunded boolean; v_state public.payment_state;
begin
  select final_amount into v_final from public.events where id = _event;
  select coalesce(sum(amount) filter (where status = 'verified'), 0),
         bool_or(status = 'pending_verification'), bool_or(status = 'refunded')
    into v_verified, v_pending, v_refunded
  from public.payments where event_id = _event;

  if v_final is not null and v_verified >= v_final and v_final > 0 then v_state := 'paid';
  elsif v_verified > 0 then v_state := 'partially_paid';
  elsif coalesce(v_pending, false) then v_state := 'pending_verification';
  elsif coalesce(v_refunded, false) then v_state := 'refunded';
  else v_state := 'unpaid';
  end if;

  perform set_config('intezaam.internal', 'on', true);
  update public.events set payment_status = v_state where id = _event;

  if v_state = 'paid' then
    update public.platform_commissions set status = 'earned' where event_id = _event and status = 'pending';
    update public.vendor_payouts set status = 'ready' where event_id = _event and status = 'pending';
  else
    update public.platform_commissions set status = 'pending' where event_id = _event and status = 'earned';
    update public.vendor_payouts set status = 'pending' where event_id = _event and status = 'ready';
  end if;
end $$;

-- ============ messaging triggers ============
create or replace function public.trg_message_inserted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_subject text; v_name text;
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id returning subject into v_subject;
  update public.conversation_members set last_read_at = new.created_at where conversation_id = new.conversation_id and user_id = new.sender_id;
  select coalesce(nullif(full_name, ''), 'Someone') into v_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, type, title, body, link)
  select m.user_id, 'message', 'New message from ' || v_name, left(new.body, 140), '/messages?c=' || new.conversation_id
  from public.conversation_members m
  where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id
    and not exists (select 1 from public.notifications n where n.user_id = m.user_id and n.is_read = false
                    and n.link = '/messages?c=' || new.conversation_id);
  return null;
end $$;
create trigger messages_after_insert after insert on public.messages
for each row execute function public.trg_message_inserted();

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.customers enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_portfolio enable row level security;
alter table public.event_categories enable row level security;
alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_images enable row level security;
alter table public.events enable row level security;
alter table public.event_items enable row level security;
alter table public.custom_requirements enable row level security;
alter table public.vendor_assignments enable row level security;
alter table public.vendor_quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.payments enable row level security;
alter table public.platform_commissions enable row level security;
alter table public.vendor_payouts enable row level security;
alter table public.reviews enable row level security;
alter table public.audit_logs enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin() or public.shares_conversation_with(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_admin()) with check (id = (select auth.uid()) or public.is_admin());

-- user_roles: read own; only admins write
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy user_roles_admin_write on public.user_roles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy customers_select on public.customers for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy customers_update on public.customers for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- vendors
create policy vendors_select on public.vendors for select to anon, authenticated
  using (status = 'approved' or user_id = (select auth.uid()) or public.is_admin());
create policy vendors_admin_insert on public.vendors for insert to authenticated with check (public.is_admin());
create policy vendors_update on public.vendors for update to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());
create policy vendors_admin_delete on public.vendors for delete to authenticated using (public.is_admin());

create policy vendor_portfolio_select on public.vendor_portfolio for select to anon, authenticated using (true);
create policy vendor_portfolio_write on public.vendor_portfolio for all to authenticated
  using (public.is_admin() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid())))
  with check (public.is_admin() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid())));

-- catalog: public read, admin write
create policy event_categories_read on public.event_categories for select to anon, authenticated using (true);
create policy event_categories_write on public.event_categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy service_categories_read on public.service_categories for select to anon, authenticated using (true);
create policy service_categories_write on public.service_categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy services_read on public.services for select to anon, authenticated using (true);
create policy services_write on public.services for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy service_images_read on public.service_images for select to anon, authenticated using (true);
create policy service_images_write on public.service_images for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- events & children
create policy events_select on public.events for select to authenticated using (public.can_view_event(id));
create policy events_admin_update on public.events for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy event_items_select on public.event_items for select to authenticated using (public.can_view_event(event_id));
create policy event_items_admin_write on public.event_items for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy custom_req_select on public.custom_requirements for select to authenticated using (public.can_view_event(event_id));
create policy custom_req_admin_write on public.custom_requirements for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy assignments_select on public.vendor_assignments for select to authenticated
  using (public.is_admin() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid())));

create policy quotes_select on public.vendor_quotes for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid()))
    or (status in ('selected', 'approved') and exists (select 1 from public.events e where e.id = event_id and e.customer_id = (select auth.uid())))
  );
create policy quote_items_select on public.quote_items for select to authenticated
  using (exists (select 1 from public.vendor_quotes q where q.id = quote_id));  -- inherits quotes_select via RLS on the subquery

-- messaging
create policy conversations_select on public.conversations for select to authenticated
  using (public.is_admin() or public.is_conversation_member(id));
create policy conv_members_select on public.conversation_members for select to authenticated
  using (public.is_admin() or public.is_conversation_member(conversation_id));
create policy conv_members_update_own on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy messages_select on public.messages for select to authenticated
  using (public.is_admin() or public.is_conversation_member(conversation_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_conversation_member(conversation_id));

-- notifications
create policy notifications_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

-- money (writes only through security-definer workflow functions)
create policy payments_select on public.payments for select to authenticated
  using (public.is_admin() or exists (select 1 from public.events e where e.id = event_id and e.customer_id = (select auth.uid())));
create policy commissions_select on public.platform_commissions for select to authenticated
  using (public.is_admin() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid())));
create policy payouts_select on public.vendor_payouts for select to authenticated
  using (public.is_admin() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = (select auth.uid())));

-- reviews
create policy reviews_select on public.reviews for select to anon, authenticated using (true);
create policy reviews_insert on public.reviews for insert to authenticated
  with check (
    customer_id = (select auth.uid()) and exists (
      select 1 from public.events e join public.vendor_quotes q on q.id = e.selected_quote_id
      where e.id = event_id and e.customer_id = (select auth.uid()) and e.status = 'completed' and q.vendor_id = reviews.vendor_id)
  );

create policy audit_select on public.audit_logs for select to authenticated using (public.is_admin());

-- internal helpers must not be callable directly by clients
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_admins(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.log_audit(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.recalc_event_total(uuid) from public, anon, authenticated;
revoke execute on function public.recalc_payment_status(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
