-- Signed-out visitors may only call is_admin() (used by public read policies). Everything else needs a session.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    if f.proname <> 'is_admin' then
      execute format('revoke execute on function %s from public, anon', f.sig);
    end if;
    if f.proname in ('guard_event_item','guard_event_write','guard_vendor_update','trg_message_inserted','trg_recalc_event_total','handle_new_user','set_updated_at') then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;
grant execute on function public.has_role(public.app_role), public.is_admin(), public.my_vendor_id(), public.can_view_event(uuid),
  public.is_conversation_member(uuid), public.shares_conversation_with(uuid),
  public.submit_event_request(jsonb), public.customer_cancel_event(uuid, text), public.admin_update_event_status(uuid, public.event_status, text),
  public.admin_assign_vendors(uuid, uuid[], text), public.vendor_respond_assignment(uuid, boolean, text), public.vendor_submit_quote(uuid, jsonb),
  public.admin_select_quote(uuid, text), public.customer_respond_quote(uuid, boolean, text),
  public.record_payment(uuid, numeric, public.payment_method, text, text, text), public.admin_review_payment(uuid, text, text),
  public.admin_mark_payout_paid(uuid, public.payment_method, text, text), public.start_conversation(uuid, uuid, text),
  public.mark_conversation_read(uuid), public.my_conversations(), public.admin_list_users(), public.event_customer_name(uuid)
to authenticated;
grant execute on function public.is_admin() to anon;
