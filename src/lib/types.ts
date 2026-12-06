export type Role = 'admin' | 'customer' | 'vendor'
export type PricingUnit = 'per_item' | 'per_person' | 'per_hour' | 'per_day' | 'per_sqft' | 'package'
export type EventStatus =
  | 'draft' | 'submitted' | 'under_review' | 'awaiting_quotes' | 'quotation_received'
  | 'awaiting_customer_approval' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'rejected'
export type PaymentState = 'unpaid' | 'pending_verification' | 'partially_paid' | 'paid' | 'refunded'
export type PaymentMethod = 'cash' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'card' | 'other'

export interface Profile {
  id: string; full_name: string; email: string | null; phone: string | null; city: string | null; avatar_url: string | null; created_at: string
  pref_theme?: 'light' | 'dark' | null; pref_lang?: 'en' | 'ur' | null
}
export interface Vendor {
  id: string; user_id: string | null; business_name: string; description: string | null; city: string; phone: string | null
  email: string | null; specialties: string[]; logo_url: string | null; is_available: boolean
  status: 'pending' | 'approved' | 'suspended'; is_demo: boolean; created_at: string
}
export interface EventCategory {
  id: string; slug: string; name: string; urdu_name: string | null; description: string | null; image_url: string | null
  starting_price: number | null; sort_order: number; is_active: boolean
}
export interface ServiceCategory { id: string; slug: string; name: string; description: string | null; icon: string | null; sort_order: number }
export interface Service {
  id: string; category_id: string; name: string; description: string | null; image_url: string | null; unit_price: number
  pricing_unit: PricingUnit; subcategory: string | null; meal_types: string[]; is_available: boolean; sort_order: number
}
export interface EventRow {
  id: string; order_code: string; customer_id: string; event_category_id: string | null; title: string; event_date: string
  event_time: string | null; city: string; venue_address: string; guest_count: number; budget: number | null; meal_type: string | null
  special_instructions: string | null; estimated_total: number; final_amount: number | null; selected_quote_id: string | null
  status: EventStatus; payment_status: PaymentState; cancel_reason: string | null; is_demo: boolean
  submitted_at: string | null; confirmed_at: string | null; completed_at: string | null; created_at: string; updated_at: string
  event_categories?: { name: string; slug: string } | null
}
export interface EventItem {
  id: string; event_id: string; service_id: string | null; service_name: string; category_slug: string | null
  pricing_unit: PricingUnit; quantity: number; unit_price: number; line_total: number; notes: string | null
}
export interface CustomRequirement {
  id: string; event_id: string; title: string; quantity: number; description: string | null; reference_image_path: string | null
  status: 'pending' | 'priced' | 'rejected'; admin_unit_price: number | null; admin_note: string | null
}
export interface Assignment {
  id: string; event_id: string; vendor_id: string; status: 'invited' | 'accepted' | 'declined' | 'quoted' | 'selected' | 'not_selected'
  admin_message: string | null; vendor_response: string | null; created_at: string
}
export interface Quote {
  id: string; event_id: string; vendor_id: string; status: 'submitted' | 'withdrawn' | 'selected' | 'approved' | 'rejected'
  is_available: boolean; total_amount: number; completion_time: string | null; included_services: string | null
  excluded_services: string | null; additional_requirements: string | null; notes: string | null; version: number
  created_at: string; updated_at: string; quote_items?: QuoteItem[]; vendors?: { business_name: string } | null
}
export interface QuoteItem {
  id: string; quote_id: string; description: string; quantity: number; unit_price: number; line_total: number
  event_item_id: string | null; custom_requirement_id: string | null; reference_price: number | null
}
export interface Payment {
  id: string; event_id: string; amount: number; method: PaymentMethod; reference: string | null
  status: 'pending_verification' | 'verified' | 'rejected' | 'refunded'; proof_path: string | null; notes: string | null
  is_demo: boolean; paid_at: string; verified_at: string | null; created_at: string
  events?: { order_code: string; title: string } | null
}
export interface Commission {
  id: string; event_id: string; vendor_id: string; gross_amount: number; commission_rate: number; commission_amount: number
  vendor_share: number; status: 'pending' | 'earned' | 'void'; created_at: string
  events?: { order_code: string; title: string; event_date: string; event_category_id: string | null } | null
  vendors?: { business_name: string } | null
}
export interface Payout {
  id: string; event_id: string; vendor_id: string; amount: number; status: 'pending' | 'ready' | 'paid' | 'void'
  method: PaymentMethod | null; reference: string | null; paid_at: string | null; created_at: string
  events?: { order_code: string; title: string; event_date: string } | null
  vendors?: { business_name: string } | null
}
export interface Notification {
  id: string; user_id: string; type: string; title: string; body: string | null; link: string | null; is_read: boolean; created_at: string
}
export interface ConversationSummary {
  id: string; subject: string; event_id: string | null; last_message_at: string; unread: number; last_body: string | null
  members: { id: string; name: string; role: Role }[] | null
}
export interface Message { id: string; conversation_id: string; sender_id: string; body: string; created_at: string }
