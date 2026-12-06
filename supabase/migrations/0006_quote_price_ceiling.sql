-- Vendor quotes may exceed the INTEZAAM (admin-set) price by at most 10% per line.
create or replace function public.max_quote_markup() returns numeric language sql immutable as $$ select 0.10::numeric $$;

alter table public.quote_items
  add column event_item_id uuid references public.event_items (id) on delete set null,
  add column custom_requirement_id uuid references public.custom_requirements (id) on delete set null,
  add column reference_price numeric(12,2),
  add constraint quote_items_price_ceiling check (reference_price is null or unit_price <= round(reference_price * 1.10, 2));

create or replace function public.vendor_submit_quote(p_event uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_vendor public.vendors; v_a public.vendor_assignments; v_event public.events;
  v_quote public.vendor_quotes; v_item jsonb; v_total numeric := 0; v_has_items boolean;
  v_ref numeric; v_name text; v_cap numeric;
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
      -- price ceiling: a line tied to a requested service may be at most 10% above the INTEZAAM price
      v_ref := null;
      if nullif(v_item->>'event_item_id', '') is not null then
        select unit_price, service_name into v_ref, v_name from public.event_items
          where id = (v_item->>'event_item_id')::uuid and event_id = p_event;
        if not found then raise exception 'Invalid quotation line'; end if;
      elsif nullif(v_item->>'custom_requirement_id', '') is not null then
        select admin_unit_price, title into v_ref, v_name from public.custom_requirements
          where id = (v_item->>'custom_requirement_id')::uuid and event_id = p_event;
        if not found then raise exception 'Invalid quotation line'; end if;
      end if;
      if v_ref is not null then
        v_cap := round(v_ref * (1 + public.max_quote_markup()), 2);
        if (v_item->>'unit_price')::numeric > v_cap then
          raise exception '% can be quoted at most ₨% per unit (INTEZAAM price ₨% + 10%%)', v_name,
            to_char(v_cap, 'FM999,999,999,990.##'), to_char(v_ref, 'FM999,999,999,990.##');
        end if;
      end if;
      v_total := v_total + round((v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric, 2);
    end loop;
  else
    v_total := (p->>'total_amount')::numeric;
    if v_total > round(v_event.estimated_total * (1 + public.max_quote_markup()), 2) then
      raise exception 'A lump-sum quotation can be at most 10%% above the order estimate (₨%)',
        to_char(round(v_event.estimated_total * (1 + public.max_quote_markup()), 2), 'FM999,999,999,990');
    end if;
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
    insert into public.quote_items (quote_id, description, quantity, unit_price, event_item_id, custom_requirement_id, reference_price)
    select v_quote.id, left(i->>'description', 200), (i->>'quantity')::numeric, (i->>'unit_price')::numeric,
           ei.id, cr.id, coalesce(ei.unit_price, cr.admin_unit_price)
    from jsonb_array_elements(p->'items') i
    left join public.event_items ei on ei.id = nullif(i->>'event_item_id', '')::uuid and ei.event_id = p_event
    left join public.custom_requirements cr on cr.id = nullif(i->>'custom_requirement_id', '')::uuid and cr.event_id = p_event;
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

revoke execute on function public.vendor_submit_quote(uuid, jsonb) from public, anon;
grant execute on function public.vendor_submit_quote(uuid, jsonb) to authenticated;
