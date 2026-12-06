import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { EventCategory, Service, ServiceCategory, Vendor } from './types'

async function must<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

export function useEventCategories() {
  return useQuery({
    queryKey: ['event_categories'],
    queryFn: () => must<EventCategory[]>(supabase.from('event_categories').select('*').order('sort_order')),
    staleTime: 60_000,
  })
}

export function useServiceCategories() {
  return useQuery({
    queryKey: ['service_categories'],
    queryFn: () => must<ServiceCategory[]>(supabase.from('service_categories').select('*').order('sort_order')),
    staleTime: 60_000,
  })
}

export function useServices() {
  return useQuery({
    queryKey: ['services'],
    queryFn: () => must<Service[]>(supabase.from('services').select('*').order('sort_order')),
    staleTime: 30_000,
  })
}

export function useApprovedVendors() {
  return useQuery({
    queryKey: ['vendors', 'approved'],
    queryFn: () => must<Vendor[]>(supabase.from('vendors').select('*').eq('status', 'approved').order('business_name')),
  })
}

export { must }
