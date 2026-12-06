import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.trim().split('=')))
const PW = fs.readFileSync('test-accounts.local', 'utf8').match(/^admin\s+\S+\s+(\S+)/m)[1]
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const login = async (email) => { const c = mk(); const { error } = await c.auth.signInWithPassword({ email, password: PW }); if (error) throw new Error(email + ': ' + error.message); return c }
let fails = 0
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++ }
const expectErr = async (p, msg) => { const { error } = await p; ok(!!error, msg + (error ? ` (${error.message})` : ' — NO ERROR')) }
const must = async (p, msg) => { const r = await p; if (r.error) { ok(false, msg + ': ' + r.error.message); throw r.error } ok(true, msg); return r.data }

const cust = await login('test.customer@intezaam.test')
const admin = await login('test.admin@intezaam.test')
const vend = await login('demo.noor@intezaam.test')
const vend2 = await login('test.vendor@intezaam.test')
const anon = mk()

// catalog prices come from DB
const { data: svcs } = await cust.from('services').select('id, name, unit_price, pricing_unit').limit(3)
const { data: cat } = await cust.from('event_categories').select('id').eq('slug', 'mehndi').single()
const items = svcs.map((s) => ({ service_id: s.id, quantity: 2, unit_price: 1 /* ignored by server */ }))
const sub = await must(cust.rpc('submit_event_request', { p: { event_category_id: cat.id, title: 'E2E Mehndi (Test)', event_date: '2027-02-14', event_time: '19:00', city: 'Lahore', venue_address: 'Test Marquee, DHA Phase 5', guest_count: 150, budget: 500000, items, custom: [{ title: 'Phoolon ka jhoola', quantity: 1, description: 'swing with fresh flowers' }] } }), 'customer submits event request')
const ev = sub.id
const { data: e1 } = await cust.from('events').select('*').eq('id', ev).single()
const expected = svcs.reduce((s, x) => s + 2 * Number(x.unit_price), 0)
ok(Number(e1.estimated_total) === expected, `estimate uses catalog prices (${e1.estimated_total} = ${expected})`)
ok(e1.status === 'submitted', 'status submitted, order ' + e1.order_code)

// tampering
await expectErr(cust.from('events').update({ status: 'confirmed' }).eq('id', ev).select().single(), 'customer cannot set status directly')
await expectErr(cust.from('event_items').update({ unit_price: 1 }).eq('event_id', ev).select().single(), 'customer cannot edit item prices')
await expectErr(cust.rpc('admin_assign_vendors', { p_event: ev, p_vendor_ids: [], p_message: null }), 'customer cannot call admin RPC')
await expectErr(cust.from('user_roles').insert({ user_id: (await cust.auth.getUser()).data.user.id, role: 'admin' }), 'customer cannot grant self admin')
await expectErr(vend2.from('vendors').update({ status: 'approved' }).eq('email', 'test.vendor@intezaam.test').select().single(), 'pending vendor cannot self-approve')
const { data: anonEv } = await anon.from('events').select('id'); ok(anonEv.length === 0, 'anon sees no events')
const { data: v2ev } = await vend2.from('events').select('id'); ok(v2ev.length === 0, 'unassigned vendor sees no events')
const { data: vev0 } = await vend.from('events').select('id').eq('id', ev); ok(vev0.length === 0, 'vendor cannot see event before assignment')

// admin flow
const { data: vrows } = await admin.from('vendors').select('id, business_name, user_id')
const noor = vrows.find((v) => v.business_name.startsWith('Noor'))
const other = vrows.find((v) => v.business_name.startsWith('Rang'))
ok(!!noor.user_id, 'Noor demo vendor linked to test login')
const { data: custReq } = await admin.from('custom_requirements').select('id').eq('event_id', ev).single()
await must(admin.from('custom_requirements').update({ status: 'priced', admin_unit_price: 25000 }).eq('id', custReq.id), 'admin prices custom requirement')
await must(admin.rpc('admin_update_event_status', { p_event: ev, p_status: 'under_review', p_note: null }), 'admin marks under review')
await must(admin.rpc('admin_assign_vendors', { p_event: ev, p_vendor_ids: [noor.id, other.id], p_message: 'Please quote' }), 'admin assigns 2 vendors')

// vendor flow
const { data: asg } = await vend.from('vendor_assignments').select('id, status').eq('event_id', ev).single()
const { data: vev } = await vend.from('events').select('id').eq('id', ev); ok(vev.length === 1, 'assigned vendor can now see event')
const { data: otherQ } = await vend.from('vendor_assignments').select('id').eq('event_id', ev); ok(otherQ.length === 1, 'vendor sees only own assignment')
const { data: pays0 } = await vend.from('payments').select('id').eq('event_id', ev); ok(pays0.length === 0, 'vendor cannot see payments')
await must(vend.rpc('vendor_respond_assignment', { p_assignment: asg.id, p_accept: true, p_response: null }), 'vendor accepts')
const cname = await must(vend.rpc('event_customer_name', { p_event: ev }), 'vendor reads customer name'); console.log('   customer:', cname)
const { data: eitems } = await vend.from('event_items').select('id, unit_price').eq('event_id', ev)
const capLine = (mult) => ({ description: 'Capped line', quantity: 1, unit_price: Math.round(Number(eitems[0].unit_price) * mult), event_item_id: eitems[0].id })
await expectErr(vend.rpc('vendor_submit_quote', { p_event: ev, p: { items: [capLine(1.2)] } }), 'quote 20% above INTEZAAM price rejected')
await expectErr(vend.rpc('vendor_submit_quote', { p_event: ev, p: { total_amount: Math.round(e1.estimated_total * 2) } }), 'lump-sum quote far above estimate rejected')
await must(vend.rpc('vendor_submit_quote', { p_event: ev, p: { items: [capLine(1.1)] } }), 'quote at +10% accepted')
const qid = await must(vend.rpc('vendor_submit_quote', { p_event: ev, p: { items: [{ description: 'Mehndi decor package', quantity: 1, unit_price: 300000 }, { description: 'Phoolon ka jhoola', quantity: 1, unit_price: 40000 }], is_available: true, completion_time: '5 hours setup', included_services: 'Stage, lights', notes: 'Test quote' } }), 'vendor submits quote')
const { data: q } = await admin.from('vendor_quotes').select('total_amount').eq('id', qid).single()
const { data: qv } = await admin.from('vendor_quotes').select('version').eq('id', qid).single(); ok(qv.version === 2, 'revision bumps version to 2')
ok(Number(q.total_amount) === 340000, 'quote total computed server-side = 340000')
await expectErr(vend.rpc('admin_select_quote', { p_quote: qid, p_note: null }), 'vendor cannot select own quote')

// admin selects, customer approves
await must(admin.rpc('admin_select_quote', { p_quote: qid, p_note: 'Best value' }), 'admin selects quote')
const { data: e2 } = await cust.from('events').select('status, final_amount').eq('id', ev).single()
ok(e2.status === 'awaiting_customer_approval' && Number(e2.final_amount) === 340000, 'customer sees quote awaiting approval: ' + e2.status)
await must(cust.rpc('customer_respond_quote', { p_event: ev, p_approve: true, p_note: null }), 'customer approves')
const { data: comm } = await admin.from('platform_commissions').select('*').eq('event_id', ev).single()
ok(Number(comm.commission_amount) === 34000 && Number(comm.vendor_share) === 306000, `commission 10% = ${comm.commission_amount}, vendor 90% = ${comm.vendor_share}`)
const { data: payout } = await admin.from('vendor_payouts').select('*').eq('event_id', ev).single()
ok(payout.status === 'pending' && Number(payout.amount) === 306000, 'payout pending 306000')

// payments
const ref = 'E2E-' + Date.now()
await must(cust.rpc('record_payment', { p_event: ev, p_amount: 100000, p_method: 'bank_transfer', p_reference: ref, p_notes: 'advance', p_proof_path: null }), 'customer records advance')
await expectErr(cust.rpc('record_payment', { p_event: ev, p_amount: 1000, p_method: 'bank_transfer', p_reference: ref, p_notes: null, p_proof_path: null }), 'duplicate reference rejected')
await expectErr(cust.rpc('record_payment', { p_event: ev, p_amount: 300000, p_method: 'cash', p_reference: null, p_notes: null, p_proof_path: null }), 'overpayment rejected')
await expectErr(cust.from('payments').update({ status: 'verified' }).eq('event_id', ev).select().single(), 'customer cannot verify own payment')
const { data: p1 } = await admin.from('payments').select('id').eq('reference', ref).single()
await must(admin.rpc('admin_review_payment', { p_payment: p1.id, p_action: 'verify', p_note: null }), 'admin verifies advance')
let { data: e3 } = await cust.from('events').select('payment_status').eq('id', ev).single(); ok(e3.payment_status === 'partially_paid', 'payment status partially_paid')
await expectErr(admin.rpc('admin_mark_payout_paid', { p_payout: payout.id, p_method: 'bank_transfer', p_reference: 'X', p_notes: null }), 'payout blocked until fully paid')
await must(cust.rpc('record_payment', { p_event: ev, p_amount: 240000, p_method: 'jazzcash', p_reference: ref + '-2', p_notes: null, p_proof_path: null }), 'customer records balance')
const { data: p2 } = await admin.from('payments').select('id').eq('reference', ref + '-2').single()
await must(admin.rpc('admin_review_payment', { p_payment: p2.id, p_action: 'verify', p_note: null }), 'admin verifies balance');
({ data: e3 } = await cust.from('events').select('payment_status').eq('id', ev).single()); ok(e3.payment_status === 'paid', 'payment status paid')
const { data: po2 } = await admin.from('vendor_payouts').select('status').eq('id', payout.id).single(); ok(po2.status === 'ready', 'payout ready')
await must(admin.rpc('admin_mark_payout_paid', { p_payout: payout.id, p_method: 'bank_transfer', p_reference: 'PAYOUT-' + ref, p_notes: null }), 'admin pays vendor')
const { data: vpo } = await vend.from('vendor_payouts').select('status, amount').eq('event_id', ev).single(); ok(vpo.status === 'paid', 'vendor sees payout paid')
await must(admin.rpc('admin_update_event_status', { p_event: ev, p_status: 'completed', p_note: null }), 'admin completes event')

// messaging + notifications
const convs = await must(cust.rpc('my_conversations'), 'customer lists conversations')
const oc = convs.find((c) => c.event_id === ev)
await must(cust.from('messages').insert({ conversation_id: oc.id, sender_id: (await cust.auth.getUser()).data.user.id, body: 'Shukriya! (test)' }), 'customer sends message')
const { data: vm } = await vend2.from('messages').select('id').eq('conversation_id', oc.id); ok(vm.length === 0, 'outsider vendor cannot read conversation')
const { data: notes } = await cust.from('notifications').select('title'); ok(notes.length > 0, `customer has ${notes.length} notifications`)
const { data: vnotes } = await vend.from('notifications').select('title'); ok(vnotes.length > 0, `vendor has ${vnotes.length} notifications`)

console.log(fails ? `\n${fails} FAILURES` : '\nALL PASSED', '· test event', e1.order_code)
process.exit(fails ? 1 : 0)
