-- INTEZAAM core schema
create extension if not exists pgcrypto;

-- ---------- Enums ----------
create type public.app_role as enum ('admin', 'customer', 'vendor');
create type public.vendor_status as enum ('pending', 'approved', 'suspended');
create type public.pricing_unit as enum ('per_item', 'per_person', 'per_hour', 'per_day', 'per_sqft', 'package');
create type public.event_status as enum (
  'draft', 'submitted', 'under_review', 'awaiting_quotes', 'quotation_received',
  'awaiting_customer_approval', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected'
);
create type public.payment_state as enum ('unpaid', 'pending_verification', 'partially_paid', 'paid', 'refunded');
create type public.assignment_status as enum ('invited', 'accepted', 'declined', 'quoted', 'selected', 'not_selected');
create type public.quote_status as enum ('submitted', 'withdrawn', 'selected', 'approved', 'rejected');
create type public.payment_method as enum ('cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'card', 'other');
create type public.payment_record_status as enum ('pending_verification', 'verified', 'rejected', 'refunded');
create type public.payout_status as enum ('pending', 'ready', 'paid', 'void');
create type public.commission_status as enum ('pending', 'earned', 'void');
create type public.custom_req_status as enum ('pending', 'priced', 'rejected');

-- ---------- People ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  phone text check (phone is null or char_length(phone) <= 30),
  city text check (city is null or char_length(city) <= 80),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

create table public.customers (
  id uuid primary key references public.profiles (id) on delete cascade,
  default_address text,
  created_at timestamptz not null default now()
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  business_name text not null check (char_length(business_name) between 2 and 120),
  description text,
  city text not null default 'Lahore',
  phone text,
  email text,
  specialties text[] not null default '{}',
  logo_url text,
  is_available boolean not null default true,
  status public.vendor_status not null default 'pending',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vendors_status_idx on public.vendors (status);

create table public.vendor_portfolio (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  image_url text not null,
  caption text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index vendor_portfolio_vendor_idx on public.vendor_portfolio (vendor_id);

-- ---------- Catalog ----------
create table public.event_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  urdu_name text,
  description text,
  image_url text,
  starting_price numeric(12,2) check (starting_price is null or starting_price >= 0),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  icon text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.service_categories (id) on delete restrict,
  name text not null check (char_length(name) between 2 and 120),
  description text,
  image_url text,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  pricing_unit public.pricing_unit not null default 'per_item',
  subcategory text,            -- e.g. pakistani, fast_food, desserts, drinks, package
  meal_types text[] not null default '{}',  -- breakfast, brunch, lunch, dinner, hi_tea, fast_food, traditional
  is_available boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index services_category_idx on public.services (category_id);

create table public.service_images (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete cascade,
  url text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index service_images_service_idx on public.service_images (service_id);

-- ---------- Events / orders ----------
create sequence public.order_code_seq start 1001;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  customer_id uuid not null references public.profiles (id) on delete restrict,
  event_category_id uuid references public.event_categories (id) on delete set null,
  title text not null check (char_length(title) between 2 and 140),
  event_date date not null,
  event_time text,
  city text not null check (char_length(city) between 2 and 80),
  venue_address text not null check (char_length(venue_address) between 3 and 300),
  guest_count int not null check (guest_count between 1 and 10000),
  budget numeric(14,2) check (budget is null or budget >= 0),
  meal_type text,
  special_instructions text check (special_instructions is null or char_length(special_instructions) <= 3000),
  estimated_total numeric(14,2) not null default 0,
  final_amount numeric(14,2),
  selected_quote_id uuid,
  status public.event_status not null default 'submitted',
  payment_status public.payment_state not null default 'unpaid',
  cancel_reason text,
  is_demo boolean not null default false,
  submitted_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_customer_idx on public.events (customer_id);
create index events_status_idx on public.events (status);
create index events_date_idx on public.events (event_date);

create table public.event_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  service_id uuid references public.services (id) on delete set null,
  service_name text not null,
  category_slug text,
  pricing_unit public.pricing_unit not null,
  quantity numeric(12,2) not null check (quantity > 0 and quantity <= 100000),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  notes text,
  created_at timestamptz not null default now()
);
create index event_items_event_idx on public.event_items (event_id);

create table public.custom_requirements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 140),
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  description text,
  reference_image_path text,
  status public.custom_req_status not null default 'pending',
  admin_unit_price numeric(12,2) check (admin_unit_price is null or admin_unit_price >= 0),
  admin_note text,
  created_at timestamptz not null default now()
);
create index custom_requirements_event_idx on public.custom_requirements (event_id);

create table public.vendor_assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  status public.assignment_status not null default 'invited',
  admin_message text,
  vendor_response text,
  assigned_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, vendor_id)
);
create index vendor_assignments_vendor_idx on public.vendor_assignments (vendor_id);

create table public.vendor_quotes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  status public.quote_status not null default 'submitted',
  is_available boolean not null default true,
  total_amount numeric(14,2) not null check (total_amount >= 0),
  completion_time text,
  included_services text,
  excluded_services text,
  additional_requirements text,
  notes text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, vendor_id)
);
create index vendor_quotes_event_idx on public.vendor_quotes (event_id);

alter table public.events
  add constraint events_selected_quote_fk foreign key (selected_quote_id)
  references public.vendor_quotes (id) on delete set null;

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.vendor_quotes (id) on delete cascade,
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  created_at timestamptz not null default now()
);
create index quote_items_quote_idx on public.quote_items (quote_id);

-- ---------- Messaging ----------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events (id) on delete cascade,
  subject text not null default 'Conversation',
  created_by uuid references auth.users (id),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index conversations_event_idx on public.conversations (event_id);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

-- ---------- Money ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  method public.payment_method not null,
  reference text,
  status public.payment_record_status not null default 'pending_verification',
  proof_path text,
  notes text,
  is_demo boolean not null default false,
  paid_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id),
  verified_by uuid references auth.users (id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index payments_event_idx on public.payments (event_id);
create unique index payments_method_reference_uidx on public.payments (method, lower(reference))
  where reference is not null and status <> 'rejected';

create table public.platform_commissions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.events (id) on delete restrict,
  vendor_id uuid not null references public.vendors (id) on delete restrict,
  quote_id uuid references public.vendor_quotes (id) on delete set null,
  gross_amount numeric(14,2) not null check (gross_amount >= 0),
  commission_rate numeric(5,4) not null default 0.10 check (commission_rate = 0.10),
  commission_amount numeric(14,2) generated always as (round(gross_amount * commission_rate, 2)) stored,
  vendor_share numeric(14,2) generated always as (gross_amount - round(gross_amount * commission_rate, 2)) stored,
  status public.commission_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index platform_commissions_vendor_idx on public.platform_commissions (vendor_id);

create table public.vendor_payouts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.events (id) on delete restrict,
  vendor_id uuid not null references public.vendors (id) on delete restrict,
  commission_id uuid not null unique references public.platform_commissions (id) on delete restrict,
  amount numeric(14,2) not null check (amount >= 0),
  status public.payout_status not null default 'pending',
  method public.payment_method,
  reference text,
  notes text,
  paid_at timestamptz,
  paid_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vendor_payouts_vendor_idx on public.vendor_payouts (vendor_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  unique (event_id, customer_id)
);
create index reviews_vendor_idx on public.reviews (vendor_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);
