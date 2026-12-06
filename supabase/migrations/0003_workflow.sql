-- INTEZAAM: order workflow (all privileged changes go through these functions)

-- ---------- customer: submit an event request ----------
create or replace function public.submit_event_request(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_item jsonb;
  v_custom jsonb;
  v_service record;
  v_qty numeric;
  v_items int := 0;
  v_date date;
  v_conv uuid;
  v_draft boolean := coalesce((p->>'as_draft')::boolean, false);
begin
  if v_uid is null or not public.has_role('customer') then
    raise exception 'Only customers can submit event requests';
  end if;
  v_date := (p->>'event_date')::date;
  if v_date is null or v_date < (now() at time zone 'Asia/Karachi')::date then
    raise exception 'Event date must be today or later';
  end if;
  if coalesce((p->>'guest_count')::int, 0) < 1 then raise exception 'Guest count must be at least 1'; end if;
  if char_length(coalesce(p->>'venue_address', '')) < 3 then raise exception 'Venue address is required'; end if;
  if char_length(coalesce(p->>'city', '')) < 2 then raise exception 'City is required'; end if;

  perform set_config('intezaam.internal', 'on', true);

  insert into public.events (customer_id, event_category_id, title, event_date, event_time, city, venue_address,
                             guest_count, budget, meal_type, special_instructions, status, submitted_at)
  values (v_uid, nullif(p->>'event_category_id', '')::uuid,
          left(coalesce(nullif(p->>'title', ''), 'My event'), 140), v_date, left(p->>'event_time', 20),
          left(p->>'city', 80), left(p->>'venue_address', 300), (p->>'guest_count')::int,
          nullif(p->>'budget', '')::numeric, left(p->>'meal_type', 40), left(p->>'special_instructions', 3000),
          case when v_draft then 'draft' else 'submitted' end::public.event_status,
          case when v_draft then null else now() end)
  returning * into v_event;

  for v_item in select * from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 100000 then raise exception 'Invalid quantity'; end if;
    select s.id, s.name, s.unit_price, s.pricing_unit, s.is_available, c.slug as cat
      into v_service
    from public.services s join public.service_categories c on c.id = s.category_id
    where s.id = (v_item->>'service_id')::uuid;
    if not found then raise exception 'A selected service no longer exists'; end if;
    if not v_service.is_available then raise exception '% is currently unavailable', v_service.name; end if;
    -- prices are always taken from the catalog, never from the client
    insert into public.event_items (event_id, service_id, service_name, category_slug, pricing_unit, quantity, unit_price, notes)
    values (v_event.id, v_service.id, v_service.name, v_service.cat, v_service.pricing_unit, v_qty, v_service.unit_price,
            left(v_item->>'notes', 500));
    v_items := v_items + 1;
  end loop;

  for v_custom in select * from jsonb_array_elements(coalesce(p->'custom', '[]'::jsonb)) loop
    if char_length(coalesce(v_custom->>'title', '')) < 2 then raise exception 'Custom item needs a name'; end if;
    if v_custom->>'reference_image_path' is not null
       and not starts_with(v_custom->>'reference_image_path', v_uid::text || '/') then
      raise exception 'Invalid reference image';
    end if;
    insert into public.custom_requirements (event_id, title, quantity, description, reference_image_path)
    values (v_event.id, left(v_custom->>'title', 140), greatest(coalesce((v_custom->>'quantity')::numeric, 1), 1),
            left(v_custom->>'description', 1000), v_custom->>'reference_image_path');
    v_items := v_items + 1;
  end loop;

  if v_items = 0 then raise exception 'Select at least one service or custom item'; end if;

  -- order conversation between the customer and the INTEZAAM team
  insert into public.conversations (event_id, subject, created_by)
  values (v_event.id, 'Order ' || v_event.order_code, v_uid) returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id)
  select v_conv, v_uid union select v_conv, user_id from public.user_roles where role = 'admin';

  if not v_draft then
    perform public.notify_admins('new_request', 'New event request ' || v_event.order_code,
      v_event.title || ' on ' || to_char(v_date, 'DD Mon YYYY') || ' for ' || v_event.guest_count || ' guests',
      '/admin/requests/' || v_event.id);
    perform public.notify(v_uid, 'request_submitted', 'Request ' || v_event.order_code || ' submitted',
      'We have received your request and will share vendor quotations soon.', '/app/orders/' || v_event.id);
  end if;
  perform public.log_audit('event_submitted', 'event', v_event.id::text, jsonb_build_object('order_code', v_event.order_code));

  return jsonb_build_object('id', v_event.id, 'order_code', v_event.order_code);
end $$;

-- ---------- customer: cancel before confirmation ----------
create or replace function public.customer_cancel_event(p_event uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_event public.events;
begin
  select * into v_event from public.events where id = p_event and customer_id = auth.uid();
  if not found then raise exception 'Order not found'; end if;
  if v_event.status not in ('draft','submitted','under_review','awaiting_quotes','quotation_received','awaiting_customer_approval') then
    raise exception 'This order can no longer be cancelled online. Please message the INTEZAAM team.';
  end if;
  perform set_config('intezaam.internal', 'on', true);
  update public.events set status = 'cancelled', cancel_reason = left(p_reason, 500) where id = p_event;
  perform public.notify_admins('order_cancelled', 'Order ' || v_event.order_code || ' cancelled by customer', p_reason, '/admin/requests/' || p_event);
  perform public.log_audit('event_cancelled_by_customer', 'event', p_event::text, jsonb_build_object('reason', p_reason));
end $$;

-- ---------- admin: status changes ----------
create or replace function public.admin_update_event_status(p_event uuid, p_status public.event_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v_vendor_user uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_event from public.events where id = p_event for update;
  if not found then raise exception 'Order not found'; end if;
  if p_status in ('confirmed', 'awaiting_customer_approval', 'quotation_received', 'draft') then
    raise exception 'Use the quotation workflow to move an order to %', p_status;
  end if;
  if p_status = 'in_progress' and v_event.status <> 'confirmed' then raise exception 'Only confirmed orders can start'; end if;
  if p_status = 'completed' and v_event.status not in ('confirmed', 'in_progress') then raise exception 'Only confirmed orders can be completed'; end if;
  if v_event.status in ('completed', 'cancelled') then raise exception 'Order is already %', v_event.status; end if;

  perform set_config('intezaam.internal', 'on', true);
  update public.events set status = p_status,
    cancel_reason = case when p_status in ('cancelled','rejected') then left(p_note, 500) else cancel_reason end,
    completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_event;

  if p_status = 'cancelled' then
    update public.platform_commissions set status = 'void' where event_id = p_event;
    update public.vendor_payouts set status = 'void' where event_id = p_event and status <> 'paid';
  end if;

  perform public.notify(v_event.customer_id, 'status_change', 'Order ' || v_event.order_code || ': ' || replace(p_status::text, '_', ' '),
    coalesce(p_note, 'Your order status was updated.'), '/app/orders/' || p_event);
  select v.user_id into v_vendor_user from public.vendor_quotes q join public.vendors v on v.id = q.vendor_id where q.id = v_event.selected_quote_id;
  perform public.notify(v_vendor_user, 'status_change', 'Order ' || v_event.order_code || ': ' || replace(p_status::text, '_', ' '),
    p_note, '/vendor/requests/' || p_event);
  perform public.log_audit('event_status_changed', 'event', p_event::text, jsonb_build_object('from', v_event.status, 'to', p_status, 'note', p_note));
end $$;

-- ---------- admin: send request to vendors ----------
create or replace function public.admin_assign_vendors(p_event uuid, p_vendor_ids uuid[], p_message text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v_vendor record; v_count int := 0; v_conv uuid;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_event from public.events where id = p_event;
  if not found then raise exception 'Order not found'; end if;
  if v_event.status in ('confirmed','in_progress','completed','cancelled','rejected','draft') then
    raise exception 'Vendors cannot be assigned to a % order', v_event.status;
  end if;

  for v_vendor in select * from public.vendors where id = any(p_vendor_ids) and status = 'approved' loop
    insert into public.vendor_assignments (event_id, vendor_id, admin_message, assigned_by)
    values (p_event, v_vendor.id, left(p_message, 1000), auth.uid())
    on conflict (event_id, vendor_id) do nothing;
    if found then
      v_count := v_count + 1;
      if v_vendor.user_id is not null then
        perform public.notify(v_vendor.user_id, 'vendor_assignment', 'New event request ' || v_event.order_code,
          v_event.title || ' · ' || to_char(v_event.event_date, 'DD Mon YYYY') || ' · ' || v_event.guest_count || ' guests',
          '/vendor/requests/' || p_event);
        insert into public.conversations (event_id, subject, created_by)
        values (p_event, 'Order ' || v_event.order_code || ' · ' || v_vendor.business_name, auth.uid()) returning id into v_conv;
        insert into public.conversation_members (conversation_id, user_id)
        select v_conv, v_vendor.user_id union select v_conv, user_id from public.user_roles where role = 'admin';
        if p_message is not null and p_message <> '' then
          insert into public.messages (conversation_id, sender_id, body) values (v_conv, auth.uid(), left(p_message, 4000));
        end if;
      end if;
    end if;
  end loop;

  if v_count > 0 and v_event.status in ('submitted', 'under_review') then
    perform set_config('intezaam.internal', 'on', true);
    update public.events set status = 'awaiting_quotes' where id = p_event;
    perform public.notify(v_event.customer_id, 'status_change', 'Order ' || v_event.order_code || ': awaiting vendor quotes',
      'We have shared your request with our vendors.', '/app/orders/' || p_event);
  end if;
  perform public.log_audit('vendors_assigned', 'event', p_event::text, jsonb_build_object('vendors', p_vendor_ids, 'count', v_count));
  return v_count;
end $$;

-- ---------- vendor: accept / decline ----------
create or replace function public.vendor_respond_assignment(p_assignment uuid, p_accept boolean, p_response text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_a record;
begin
  select va.*, e.order_code, v.business_name into v_a
  from public.vendor_assignments va join public.vendors v on v.id = va.vendor_id join public.events e on e.id = va.event_id
  where va.id = p_assignment and v.user_id = auth.uid() and v.status = 'approved';
  if not found then raise exception 'Request not found'; end if;
  if v_a.status not in ('invited', 'accepted', 'declined') then raise exception 'This request has already been quoted or closed'; end if;
  update public.vendor_assignments set status = case when p_accept then 'accepted' else 'declined' end::public.assignment_status,
    vendor_response = left(p_response, 1000) where id = p_assignment;
  perform public.notify_admins('vendor_response', v_a.business_name || (case when p_accept then ' accepted ' else ' declined ' end) || v_a.order_code,
    p_response, '/admin/requests/' || v_a.event_id);
end $$;

-- ---------- vendor: submit / revise quotation ----------
create or replace function public.vendor_submit_quote(p_event uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_vendor public.vendors; v_a public.vendor_assignments; v_event public.events;
  v_quote public.vendor_quotes; v_item jsonb; v_total numeric := 0; v_has_items boolean;
begin
  select * into v_vendor from public.vendors where user_id = auth.uid() and status = 'approved';
  if not found then raise exception 'Approved vendor account required'; end if;
  select * into v_a from public.vendor_assignments where event_id = p_event and vendor_id = v_vendor.id;
  if not found then raise exception 'This request was not shared with you'; end if;
  if v_a.status in ('declined', 'not_selected', 'selected') then raise exception 'You can no longer quote on this request'; end if;
  select * into v_event from public.events where id = p_event;
  if v_event.status not in ('under_review','awaiting_quotes','quotation_received','awaiting_customer_approval') then
    raise exception 'Quotations are closed for this order';
  end if;
  select * into v_quote from public.vendor_quotes where event_id = p_event and vendor_id = v_vendor.id;
  if found and v_quote.status in ('selected', 'approved') then raise exception 'Your quotation is already selected and locked'; end if;

  v_has_items := jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) > 0;
  if v_has_items then
    for v_item in select * from jsonb_array_elements(p->'items') loop
      if (v_item->>'unit_price')::numeric < 0 or coalesce((v_item->>'quantity')::numeric, 0) <= 0 then
        raise exception 'Invalid quotation line';
      end if;
      v_total := v_total + round((v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric, 2);
    end loop;
  else
    v_total := (p->>'total_amount')::numeric;
  end if;
  if v_total is null or v_total <= 0 then raise exception 'Quotation total must be greater than zero'; end if;

  insert into public.vendor_quotes (event_id, vendor_id, is_available, total_amount, completion_time, included_services,
                                    excluded_services, additional_requirements, notes, status)
  values (p_event, v_vendor.id, coalesce((p->>'is_available')::boolean, true), v_total, left(p->>'completion_time', 200),
          left(p->>'included_services', 2000), left(p->>'excluded_services', 2000), left(p->>'additional_requirements', 2000),
          left(p->>'notes', 2000), 'submitted')
  on conflict (event_id, vendor_id) do update set
    is_available = excluded.is_available, total_amount = excluded.total_amount, completion_time = excluded.completion_time,
    included_services = excluded.included_services, excluded_services = excluded.excluded_services,
    additional_requirements = excluded.additional_requirements, notes = excluded.notes,
    status = 'submitted', version = public.vendor_quotes.version + 1
  returning * into v_quote;

  delete from public.quote_items where quote_id = v_quote.id;
  if v_has_items then
    insert into public.quote_items (quote_id, description, quantity, unit_price)
    select v_quote.id, left(i->>'description', 200), (i->>'quantity')::numeric, (i->>'unit_price')::numeric
    from jsonb_array_elements(p->'items') i;
  end if;

  update public.vendor_assignments set status = 'quoted' where id = v_a.id;
  if v_event.status in ('under_review', 'awaiting_quotes') then
    perform set_config('intezaam.internal', 'on', true);
    update public.events set status = 'quotation_received' where id = p_event;
  end if;
  perform public.notify_admins('new_quote', 'Quotation from ' || v_vendor.business_name,
    v_event.order_code || ': ₨' || to_char(v_total, 'FM999,999,999,990'), '/admin/requests/' || p_event);
  perform public.log_audit('quote_submitted', 'vendor_quote', v_quote.id::text, jsonb_build_object('total', v_total, 'version', v_quote.version));
  return v_quote.id;
end $$;

-- ---------- admin: choose the quotation to propose to the customer ----------
create or replace function public.admin_select_quote(p_quote uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_quote public.vendor_quotes; v_event public.events;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_quote from public.vendor_quotes where id = p_quote;
  if not found then raise exception 'Quotation not found'; end if;
  if not v_quote.is_available then raise exception 'This vendor marked themselves unavailable'; end if;
  if v_quote.status not in ('submitted', 'selected') then raise exception 'Quotation is %', v_quote.status; end if;
  select * into v_event from public.events where id = v_quote.event_id for update;
  if v_event.status not in ('under_review','awaiting_quotes','quotation_received','awaiting_customer_approval') then
    raise exception 'Order is %', v_event.status;
  end if;

  update public.vendor_quotes set status = 'submitted' where event_id = v_event.id and status = 'selected' and id <> p_quote;
  update public.vendor_quotes set status = 'selected' where id = p_quote;
  perform set_config('intezaam.internal', 'on', true);
  update public.events set selected_quote_id = p_quote, final_amount = v_quote.total_amount, status = 'awaiting_customer_approval'
  where id = v_event.id;
  perform public.notify(v_event.customer_id, 'quote_ready', 'Your quotation for ' || v_event.order_code || ' is ready',
    'Final amount ₨' || to_char(v_quote.total_amount, 'FM999,999,999,990') || '. Please review and approve.', '/app/orders/' || v_event.id);
  perform public.log_audit('quote_selected', 'event', v_event.id::text, jsonb_build_object('quote', p_quote, 'amount', v_quote.total_amount, 'note', p_note));
end $$;

-- ---------- customer: approve or decline the proposed quotation ----------
create or replace function public.customer_respond_quote(p_event uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v_quote public.vendor_quotes; v_vendor public.vendors; v_comm uuid; v_conv uuid;
begin
  select * into v_event from public.events where id = p_event and customer_id = auth.uid() for update;
  if not found then raise exception 'Order not found'; end if;
  if v_event.status <> 'awaiting_customer_approval' or v_event.selected_quote_id is null then
    raise exception 'There is no quotation waiting for your approval';
  end if;
  select * into v_quote from public.vendor_quotes where id = v_event.selected_quote_id;
  select * into v_vendor from public.vendors where id = v_quote.vendor_id;
  perform set_config('intezaam.internal', 'on', true);

  if not p_approve then
    update public.vendor_quotes set status = 'rejected' where id = v_quote.id;
    update public.events set status = 'quotation_received', selected_quote_id = null, final_amount = null where id = p_event;
    perform public.notify_admins('quote_declined', 'Customer declined quotation for ' || v_event.order_code, p_note, '/admin/requests/' || p_event);
    perform public.log_audit('quote_declined', 'event', p_event::text, jsonb_build_object('quote', v_quote.id, 'note', p_note));
    return;
  end if;

  update public.vendor_quotes set status = 'approved' where id = v_quote.id;
  update public.vendor_quotes set status = 'rejected' where event_id = p_event and id <> v_quote.id and status in ('submitted','selected');
  update public.vendor_assignments set status = case when vendor_id = v_vendor.id then 'selected' else 'not_selected' end::public.assignment_status
  where event_id = p_event;
  update public.events set status = 'confirmed', confirmed_at = now(), final_amount = v_quote.total_amount where id = p_event;

  -- commission: always 10% of the confirmed quotation amount (one row per order, enforced by unique key)
  insert into public.platform_commissions (event_id, vendor_id, quote_id, gross_amount)
  values (p_event, v_vendor.id, v_quote.id, v_quote.total_amount)
  on conflict (event_id) do nothing
  returning id into v_comm;
  if v_comm is not null then
    insert into public.vendor_payouts (event_id, vendor_id, commission_id, amount)
    select p_event, v_vendor.id, c.id, c.vendor_share from public.platform_commissions c where c.id = v_comm;
  end if;

  -- customer <-> vendor conversation, now that the vendor is confirmed for this order
  if v_vendor.user_id is not null then
    insert into public.conversations (event_id, subject, created_by)
    values (p_event, 'Booking ' || v_event.order_code || ' · ' || v_vendor.business_name, auth.uid()) returning id into v_conv;
    insert into public.conversation_members (conversation_id, user_id)
    select v_conv, auth.uid() union select v_conv, v_vendor.user_id union select v_conv, user_id from public.user_roles where role = 'admin';
  end if;

  perform public.notify(v_vendor.user_id, 'booking_confirmed', 'Booking confirmed: ' || v_event.order_code,
    'The customer approved your quotation of ₨' || to_char(v_quote.total_amount, 'FM999,999,999,990'), '/vendor/requests/' || p_event);
  perform public.notify_admins('booking_confirmed', 'Booking confirmed: ' || v_event.order_code,
    v_vendor.business_name || ' · ₨' || to_char(v_quote.total_amount, 'FM999,999,999,990'), '/admin/requests/' || p_event);
  perform public.notify(auth.uid(), 'booking_confirmed', 'Booking confirmed: ' || v_event.order_code,
    'Your event is booked with ' || v_vendor.business_name || '.', '/app/orders/' || p_event);
  perform public.recalc_payment_status(p_event);
  perform public.log_audit('booking_confirmed', 'event', p_event::text, jsonb_build_object('quote', v_quote.id, 'amount', v_quote.total_amount));
end $$;

-- ---------- payments ----------
create or replace function public.record_payment(p_event uuid, p_amount numeric, p_method public.payment_method,
  p_reference text default null, p_notes text default null, p_proof_path text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_event public.events; v_id uuid; v_outstanding numeric; v_admin boolean := public.is_admin();
begin
  select * into v_event from public.events where id = p_event;
  if not found or not (v_admin or v_event.customer_id = auth.uid()) then raise exception 'Order not found'; end if;
  if v_event.status not in ('confirmed', 'in_progress', 'completed') then raise exception 'Payments can be recorded only for confirmed bookings'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  select v_event.final_amount - coalesce(sum(amount), 0) into v_outstanding
  from public.payments where event_id = p_event and status in ('verified', 'pending_verification');
  if p_amount > v_outstanding then
    raise exception 'Amount exceeds the outstanding balance of ₨%', to_char(v_outstanding, 'FM999,999,999,990');
  end if;
  if p_proof_path is not null and not v_admin and not starts_with(p_proof_path, auth.uid()::text || '/') then
    raise exception 'Invalid proof file';
  end if;
  begin
    insert into public.payments (event_id, amount, method, reference, notes, proof_path, recorded_by)
    values (p_event, round(p_amount, 2), p_method, nullif(trim(p_reference), ''), left(p_notes, 1000), p_proof_path, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A payment with this reference has already been recorded';
  end;
  perform public.recalc_payment_status(p_event);
  if not v_admin then
    perform public.notify_admins('payment_submitted', 'Payment submitted for ' || v_event.order_code,
      '₨' || to_char(p_amount, 'FM999,999,999,990') || ' via ' || p_method::text || ' – needs verification', '/admin/finance');
  end if;
  perform public.log_audit('payment_recorded', 'payment', v_id::text, jsonb_build_object('event', p_event, 'amount', p_amount, 'method', p_method));
  return v_id;
end $$;

create or replace function public.admin_review_payment(p_payment uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; v_event public.events;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_pay from public.payments where id = p_payment for update;
  if not found then raise exception 'Payment not found'; end if;
  select * into v_event from public.events where id = v_pay.event_id;
  if p_action = 'verify' then
    if v_pay.status <> 'pending_verification' then raise exception 'Payment is already %', v_pay.status; end if;
    update public.payments set status = 'verified', verified_by = auth.uid(), verified_at = now(),
      notes = coalesce(p_note, notes) where id = p_payment;
    perform public.notify(v_event.customer_id, 'payment_verified', 'Payment verified for ' || v_event.order_code,
      '₨' || to_char(v_pay.amount, 'FM999,999,999,990') || ' has been verified. Thank you!', '/app/orders/' || v_event.id);
  elsif p_action = 'reject' then
    if v_pay.status <> 'pending_verification' then raise exception 'Payment is already %', v_pay.status; end if;
    update public.payments set status = 'rejected', verified_by = auth.uid(), verified_at = now(), notes = coalesce(p_note, notes) where id = p_payment;
    perform public.notify(v_event.customer_id, 'payment_rejected', 'Payment could not be verified for ' || v_event.order_code,
      coalesce(p_note, 'Please contact the INTEZAAM team.'), '/app/orders/' || v_event.id);
  elsif p_action = 'refund' then
    if v_pay.status <> 'verified' then raise exception 'Only verified payments can be refunded'; end if;
    update public.payments set status = 'refunded', notes = coalesce(p_note, notes) where id = p_payment;
    perform public.notify(v_event.customer_id, 'payment_refunded', 'Refund recorded for ' || v_event.order_code,
      '₨' || to_char(v_pay.amount, 'FM999,999,999,990') || ' marked as refunded.', '/app/orders/' || v_event.id);
  else
    raise exception 'Unknown action';
  end if;
  perform public.recalc_payment_status(v_pay.event_id);
  perform public.log_audit('payment_' || p_action, 'payment', p_payment::text, jsonb_build_object('amount', v_pay.amount, 'note', p_note));
end $$;

create or replace function public.admin_mark_payout_paid(p_payout uuid, p_method public.payment_method, p_reference text default null, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_p public.vendor_payouts; v_user uuid; v_code text;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  select * into v_p from public.vendor_payouts where id = p_payout for update;
  if not found then raise exception 'Payout not found'; end if;
  if v_p.status <> 'ready' then raise exception 'Payout is % – it becomes payable once the customer payment is fully verified', v_p.status; end if;
  update public.vendor_payouts set status = 'paid', method = p_method, reference = p_reference, notes = p_notes,
    paid_at = now(), paid_by = auth.uid() where id = p_payout;
  select v.user_id into v_user from public.vendors v where v.id = v_p.vendor_id;
  select order_code into v_code from public.events where id = v_p.event_id;
  perform public.notify(v_user, 'payout_paid', 'Payout sent for ' || v_code,
    '₨' || to_char(v_p.amount, 'FM999,999,999,990') || ' (90% vendor share) marked as paid.', '/vendor/earnings');
  perform public.log_audit('payout_paid', 'vendor_payout', p_payout::text, jsonb_build_object('amount', v_p.amount, 'method', p_method));
end $$;

-- ---------- messaging ----------
create or replace function public.start_conversation(p_other uuid default null, p_event uuid default null, p_subject text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_conv uuid; v_ok boolean := false; v_admin boolean := public.is_admin();
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if p_other is null then
    v_ok := true;  -- talk to the INTEZAAM team (all admins)
  elsif v_admin then
    v_ok := true;
  elsif exists (select 1 from public.user_roles where user_id = p_other and role = 'admin') then
    v_ok := true;
  elsif p_event is not null then
    -- customer <-> vendor only when that vendor is confirmed for this customer's order
    select true into v_ok from public.events e
      join public.vendor_quotes q on q.id = e.selected_quote_id and q.status = 'approved'
      join public.vendors v on v.id = q.vendor_id
    where e.id = p_event and ((e.customer_id = v_uid and v.user_id = p_other) or (v.user_id = v_uid and e.customer_id = p_other));
  end if;
  if not coalesce(v_ok, false) then raise exception 'You are not allowed to start this conversation'; end if;

  if p_other is not null then
    select c.id into v_conv from public.conversations c
    where c.event_id is not distinct from p_event
      and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = v_uid)
      and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = p_other)
      and (select count(*) from public.conversation_members m where m.conversation_id = c.id) = 2
    limit 1;
    if v_conv is not null then return v_conv; end if;
  end if;

  insert into public.conversations (event_id, subject, created_by)
  values (p_event, left(coalesce(nullif(p_subject, ''), 'Conversation'), 140), v_uid) returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, v_uid);
  if p_other is null then
    insert into public.conversation_members (conversation_id, user_id)
    select v_conv, user_id from public.user_roles where role = 'admin' and user_id <> v_uid on conflict do nothing;
  else
    insert into public.conversation_members (conversation_id, user_id) values (v_conv, p_other) on conflict do nothing;
  end if;
  return v_conv;
end $$;

create or replace function public.mark_conversation_read(p_conv uuid)
returns void language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = now() where conversation_id = p_conv and user_id = auth.uid();
  update public.notifications set is_read = true where user_id = auth.uid() and link = '/messages?c=' || p_conv and is_read = false;
$$;

-- unread counts for the signed-in user
create or replace function public.my_conversations()
returns table (id uuid, subject text, event_id uuid, last_message_at timestamptz, unread bigint, last_body text, members jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.subject, c.event_id, c.last_message_at,
    (select count(*) from public.messages m where m.conversation_id = c.id and m.created_at > cm.last_read_at and m.sender_id <> auth.uid()),
    (select m.body from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
        'role', (select r.role from public.user_roles r where r.user_id = p.id order by r.role limit 1)))
     from public.conversation_members x join public.profiles p on p.id = x.user_id where x.conversation_id = c.id)
  from public.conversations c join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = auth.uid()
  order by c.last_message_at desc;
$$;

-- ---------- admin: list of users ----------
create or replace function public.admin_list_users()
returns table (id uuid, full_name text, email text, phone text, city text, roles text[], created_at timestamptz, order_count bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.email, p.phone, p.city,
    array(select r.role::text from public.user_roles r where r.user_id = p.id),
    p.created_at, (select count(*) from public.events e where e.customer_id = p.id)
  from public.profiles p where public.is_admin() order by p.created_at desc;
$$;

-- customer name for vendors working on an order (name only, no contact details)
create or replace function public.event_customer_name(p_event uuid)
returns text language sql stable security definer set search_path = '' as $$
  select p.full_name from public.events e join public.profiles p on p.id = e.customer_id
  where e.id = p_event and public.can_view_event(p_event);
$$;

-- realtime
alter publication supabase_realtime add table public.messages, public.notifications, public.events, public.vendor_quotes, public.conversations;
