import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Assignment, CustomRequirement, EventItem, EventRow, Payment, Quote } from './types'

export interface OrderBundle {
  event: EventRow
  items: EventItem[]
  custom: CustomRequirement[]
  quotes: Quote[]
  assignments: (Assignment & { vendors: { business_name: string; user_id: string | null } | null })[]
  payments: Payment[]
}

/** Loads an order and everything attached to it. RLS decides what each role can see. */
export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['event', id],
    enabled: !!id,
    queryFn: async (): Promise<OrderBundle | null> => {
      const { data: event, error } = await supabase.from('events').select('*, event_categories(name, slug)').eq('id', id!).maybeSingle()
      if (error) throw error
      if (!event) return null
      const [items, custom, quotes, assignments, payments] = await Promise.all([
        supabase.from('event_items').select('*').eq('event_id', id!).order('created_at'),
        supabase.from('custom_requirements').select('*').eq('event_id', id!).order('created_at'),
        supabase.from('vendor_quotes').select('*, quote_items(*), vendors(business_name)').eq('event_id', id!).order('total_amount'),
        supabase.from('vendor_assignments').select('*, vendors(business_name, user_id)').eq('event_id', id!).order('created_at'),
        supabase.from('payments').select('*').eq('event_id', id!).order('created_at', { ascending: false }),
      ])
      return {
        event: event as EventRow,
        items: (items.data ?? []) as EventItem[],
        custom: (custom.data ?? []) as CustomRequirement[],
        quotes: (quotes.data ?? []) as Quote[],
        assignments: (assignments.data ?? []) as OrderBundle['assignments'],
        payments: (payments.data ?? []) as Payment[],
      }
    },
  })
}
