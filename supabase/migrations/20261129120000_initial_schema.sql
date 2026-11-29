-- =============================================================================
-- SiteWatch — initial schema (PRD v1.1)
-- Postgres on Supabase. Run with: supabase db push   (or paste into SQL editor)
--
-- Conventions
--   * uuid primary keys (gen_random_uuid) — clients may supply them for offline-safe retries
--   * money in integer paise (bigint); quantities numeric(14,3); dates as `date`
--   * every project-scoped table carries project_id; composite FKs keep children in
--     the same project as their parents
--   * Row Level Security on every table, driven by project_members.role (PRD §6)
--   * triggers enforce: updated_at, audit log, site-role column limits, PM-only approvals,
--     immutable baselines, auto-"Due" payment milestones, document versioning
-- =============================================================================

create schema if not exists app;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.member_role        as enum ('admin', 'pm', 'site_engineer', 'contractor');
create type public.phase_kind         as enum ('foundation', 'basement', 'floor', 'external', 'handover', 'other');
create type public.trade              as enum ('earthwork', 'rcc', 'masonry', 'plastering', 'joinery', 'plumbing',
                                               'electrical', 'flooring', 'painting', 'waterproofing', 'general');
create type public.activity_status    as enum ('not_started', 'in_progress', 'completed', 'on_hold');
create type public.remark_kind        as enum ('note', 'delay', 'ground', 'access', 'equipment');
create type public.media_kind         as enum ('photo', 'video', 'pdf', 'other');
create type public.work_order_status  as enum ('draft', 'active', 'completed', 'terminated');
create type public.invoice_status     as enum ('submitted', 'approved', 'rejected', 'partially_paid', 'paid');
create type public.milestone_status   as enum ('not_due', 'due', 'approved', 'paid');
create type public.indent_status      as enum ('submitted', 'approved', 'rejected', 'partially_received', 'received', 'cancelled');
create type public.movement_type      as enum ('opening', 'receipt', 'consumption', 'adjustment');
create type public.weather            as enum ('sunny', 'cloudy', 'rain', 'heavy_rain', 'windy', 'other');
create type public.diary_status       as enum ('draft', 'submitted');
create type public.ownership          as enum ('owned', 'rented');
create type public.rate_unit          as enum ('hour', 'day', 'month');
create type public.idle_reason        as enum ('breakdown', 'strike', 'no_fuel', 'no_operator', 'weather', 'no_work', 'other');
create type public.co_kind            as enum ('addition', 'omission');
create type public.co_status          as enum ('draft', 'submitted', 'approved', 'rejected', 'implemented');
create type public.doc_category       as enum ('drawing', 'permit', 'contract', 'certificate', 'license', 'insurance', 'other');
create type public.permit_status      as enum ('applied', 'approved', 'rejected', 'expired');
create type public.warranty_status    as enum ('reported', 'acknowledged', 'in_progress', 'resolved', 'disputed');
create type public.notification_kind  as enum ('activity_due', 'activity_overdue', 'indent_pending', 'indent_decided',
                                               'invoice_pending', 'budget_threshold', 'payment_due', 'permit_expiry',
                                               'dlp_expiry', 'maintenance_due', 'missing_diary', 'change_order');

-- ---------------------------------------------------------------------------
-- People, projects, membership
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  full_name           text not null check (length(trim(full_name)) > 0),
  phone               text,
  email               text,
  is_platform_admin   boolean not null default false,   -- can create projects & manage members anywhere
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Vendors are company-wide so they can be reused across future projects (NFR-4).
create table public.vendors (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) > 0),
  trade           public.trade not null,
  contact_name    text,
  phone           text,
  email           text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  gstin           text,
  address         text,
  payment_terms   text,
  is_active       boolean not null default true,
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index vendors_name_key on public.vendors (lower(name));

create table public.projects (
  id                    uuid primary key default gen_random_uuid(),
  code                  text not null unique,
  name                  text not null,
  location              text,
  client_name           text,
  main_contractor       text,
  baseline_start        date not null,
  baseline_end          date not null check (baseline_end >= baseline_start),
  -- thresholds (FR-2.5, FR-6.3, FR-7.2, FR-13.3, FR-15.3)
  budget_alert_pct      numeric(5,2) not null default 90 check (budget_alert_pct between 1 and 100),
  critical_delay_days   integer not null default 3 check (critical_delay_days >= 0),
  permit_reminder_days  integer not null default 30 check (permit_reminder_days >= 0),
  dlp_reminder_days     integer not null default 30 check (dlp_reminder_days >= 0),
  timezone              text not null default 'Asia/Kolkata',
  is_archived           boolean not null default false,
  created_by            uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table public.project_members (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        public.member_role not null,
  vendor_id   uuid references public.vendors (id),          -- contractors act for one vendor
  added_by    uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id),
  check (role <> 'contractor' or vendor_id is not null)
);
create index project_members_user_idx on public.project_members (user_id);

-- ---------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER so RLS policies can read membership safely)
-- ---------------------------------------------------------------------------
create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function app.my_role(p_project uuid) returns public.member_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.project_members m where m.project_id = p_project and m.user_id = auth.uid()
$$;

create or replace function app.is_member(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.my_role(p_project) is not null or app.is_platform_admin()
$$;

create or replace function app.has_role(p_project uuid, variadic p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.my_role(p_project) = any (p_roles)
      or ('admin' = any (p_roles) and app.is_platform_admin())
$$;

create or replace function app.is_manager(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role(p_project, 'pm', 'admin')
$$;

create or replace function app.my_vendor(p_project uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.vendor_id from public.project_members m where m.project_id = p_project and m.user_id = auth.uid()
$$;


create or replace function app.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Schedule (§3.1)
-- ---------------------------------------------------------------------------
create table public.phases (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  kind        public.phase_kind not null default 'other',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, name),
  unique (project_id, id)
);

create table public.activities (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  phase_id        uuid not null,
  name            text not null check (length(trim(name)) > 0),
  trade           public.trade not null default 'general',
  baseline_start  date not null,                         -- FR-12.4: never changes after creation
  baseline_end    date not null,
  planned_start   date not null,
  planned_end     date not null,
  actual_start    date,
  actual_end      date,
  progress        numeric(5,2) not null default 0 check (progress between 0 and 100),
  status          public.activity_status not null default 'not_started',
  predecessor_id  uuid,
  vendor_id       uuid references public.vendors (id),
  engineer_id     uuid references public.profiles (id),
  sort_order      integer not null default 0,
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, phase_id) references public.phases (project_id, id) on delete restrict,
  foreign key (project_id, predecessor_id) references public.activities (project_id, id) on delete set null (predecessor_id),
  check (baseline_end >= baseline_start),
  check (planned_end >= planned_start),
  check (actual_end is null or (actual_start is not null and actual_end >= actual_start)),
  check (status <> 'completed' or (progress = 100 and actual_end is not null)),
  check (predecessor_id is null or predecessor_id <> id)
);
create index activities_phase_idx    on public.activities (phase_id, sort_order);
create index activities_engineer_idx on public.activities (engineer_id);
create index activities_vendor_idx   on public.activities (vendor_id);
create index activities_dates_idx    on public.activities (project_id, planned_end) where status <> 'completed';

/** Is the activity "own" for the caller (assigned engineer / their vendor)? */
create or replace function app.owns_activity(p_activity uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.activities a
    join public.project_members m on m.project_id = a.project_id and m.user_id = auth.uid()
    where a.id = p_activity
      and ((m.role = 'site_engineer' and a.engineer_id = auth.uid())
        or (m.role = 'contractor'    and a.vendor_id  = m.vendor_id))
  )
$$;

create table public.activity_remarks (                  -- FR-1.6, FR-11.5
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  activity_id  uuid not null,
  kind         public.remark_kind not null default 'note',
  body         text not null check (length(trim(body)) > 0),
  created_by   uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now(),
  foreign key (project_id, activity_id) references public.activities (project_id, id) on delete cascade
);
create index activity_remarks_activity_idx on public.activity_remarks (activity_id, created_at desc);

-- Photos / videos / PDFs attached to any record (FR-9.1, FR-3.7, FR-10.3, FR-15.1).
-- Files live in Storage bucket "project-files" at  <project_id>/<entity_type>/<uuid>.<ext>
create table public.attachments (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  entity_type   text not null check (entity_type in ('activity', 'remark', 'material_movement', 'diary', 'equipment_usage',
                                                     'invoice', 'change_order', 'warranty_item')),
  entity_id     uuid not null,
  kind          public.media_kind not null default 'photo',
  storage_path  text not null unique,
  file_name     text,
  mime_type     text,
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  caption       text,
  taken_at      timestamptz,
  uploaded_by   uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index attachments_entity_idx on public.attachments (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Vendors, work orders, BOQ, invoices, payments (§3.2, §3.4, §3.14)
-- ---------------------------------------------------------------------------
create table public.work_orders (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.projects (id) on delete cascade,
  vendor_id             uuid not null references public.vendors (id),
  number                text not null,
  title                 text not null,
  scope                 text,
  contract_value_paise  bigint not null default 0 check (contract_value_paise >= 0),
  retention_pct         numeric(5,2) not null default 5 check (retention_pct between 0 and 100),
  start_date            date,
  end_date              date check (end_date is null or start_date is null or end_date >= start_date),
  status                public.work_order_status not null default 'active',
  created_by            uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (project_id, number),
  unique (project_id, id)
);

create table public.work_order_activities (
  project_id     uuid not null,
  work_order_id  uuid not null,
  activity_id    uuid not null,
  agreed_rate_paise bigint check (agreed_rate_paise is null or agreed_rate_paise >= 0),
  primary key (work_order_id, activity_id),
  foreign key (project_id, work_order_id) references public.work_orders (project_id, id) on delete cascade,
  foreign key (project_id, activity_id)   references public.activities (project_id, id)  on delete cascade
);

create table public.vendor_ratings (                    -- FR-4.4
  work_order_id  uuid primary key references public.work_orders (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  quality        smallint not null check (quality between 1 and 5),
  timeliness     smallint not null check (timeliness between 1 and 5),
  comment        text,
  rated_by       uuid not null default auth.uid() references public.profiles (id),
  rated_at       timestamptz not null default now()
);

create table public.boq_items (                         -- FR-2.1, FR-2.2
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references public.projects (id) on delete cascade,
  code                 text not null,
  description          text not null,
  trade                public.trade not null,
  phase_id             uuid,
  activity_id          uuid,
  unit                 text not null,
  baseline_qty         numeric(14,3) not null default 0 check (baseline_qty >= 0),
  baseline_rate_paise  bigint not null default 0 check (baseline_rate_paise >= 0),
  current_qty          numeric(14,3) not null default 0 check (current_qty >= 0),   -- after approved change orders
  current_rate_paise   bigint not null default 0 check (current_rate_paise >= 0),
  actual_qty           numeric(14,3) not null default 0 check (actual_qty >= 0),    -- executed to date
  baseline_amount_paise bigint generated always as (round(baseline_qty * baseline_rate_paise)::bigint) stored,
  current_amount_paise  bigint generated always as (round(current_qty * current_rate_paise)::bigint) stored,
  sort_order           integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (project_id, code),
  unique (project_id, id),
  foreign key (project_id, phase_id)    references public.phases (project_id, id)     on delete set null (phase_id),
  foreign key (project_id, activity_id) references public.activities (project_id, id) on delete set null (activity_id)
);

create table public.invoices (                          -- FR-2.3
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  vendor_id       uuid not null references public.vendors (id),
  work_order_id   uuid,
  boq_item_id     uuid,
  invoice_number  text not null,
  invoice_date    date not null,
  amount_paise    bigint not null check (amount_paise > 0),   -- excl. tax
  tax_paise       bigint not null default 0 check (tax_paise >= 0),
  description     text,
  status          public.invoice_status not null default 'submitted',
  submitted_by    uuid not null default auth.uid() references public.profiles (id),
  submitted_at    timestamptz not null default now(),
  decided_by      uuid references public.profiles (id),
  decided_at      timestamptz,
  decision_note   text,
  updated_at      timestamptz not null default now(),
  unique (vendor_id, invoice_number),
  unique (project_id, id),
  check (work_order_id is not null or boq_item_id is not null),
  foreign key (project_id, work_order_id) references public.work_orders (project_id, id),
  foreign key (project_id, boq_item_id)   references public.boq_items (project_id, id)
);
create index invoices_project_status_idx on public.invoices (project_id, status);

create table public.payment_milestones (                -- FR-2.6, FR-14.1–14.5
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references public.projects (id) on delete cascade,
  work_order_id        uuid not null,
  label                text not null,                   -- e.g. "40% on basement roof slab"
  pct_of_contract      numeric(5,2) check (pct_of_contract is null or pct_of_contract between 0 and 100),
  amount_paise         bigint not null check (amount_paise >= 0),
  trigger_phase_id     uuid,
  trigger_activity_id  uuid,
  status               public.milestone_status not null default 'not_due',
  due_at               timestamptz,
  triggered_progress   numeric(5,2),
  approved_by          uuid references public.profiles (id),
  approved_at          timestamptz,
  paid_on              date,
  off_trigger_reason   text,                            -- FR-14.5 paid ahead/behind trigger
  sort_order           integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (project_id, id),
  check ((trigger_phase_id is null) <> (trigger_activity_id is null)),
  foreign key (project_id, work_order_id)       references public.work_orders (project_id, id) on delete cascade,
  foreign key (project_id, trigger_phase_id)    references public.phases (project_id, id),
  foreign key (project_id, trigger_activity_id) references public.activities (project_id, id)
);

create table public.payments (                          -- money actually paid out
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  vendor_id     uuid not null references public.vendors (id),
  invoice_id    uuid,
  milestone_id  uuid,
  amount_paise  bigint not null check (amount_paise > 0),
  paid_on       date not null,
  mode          text,                                   -- NEFT / RTGS / cheque
  reference     text,
  recorded_by   uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now(),
  foreign key (project_id, invoice_id)   references public.invoices (project_id, id),
  foreign key (project_id, milestone_id) references public.payment_milestones (project_id, id)
);

-- ---------------------------------------------------------------------------
-- Materials (§3.3) — stock is a ledger, never a mutable number
-- ---------------------------------------------------------------------------
create table public.materials (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  unit        text not null,                            -- bag, kg, m³, nos …
  category    text not null,                            -- cement, steel, blocks, tiles …
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index materials_name_unit_key on public.materials (lower(name), unit);

create table public.project_materials (                  -- per-site reorder level (FR-3.1, FR-3.6)
  project_id     uuid not null references public.projects (id) on delete cascade,
  material_id    uuid not null references public.materials (id),
  reorder_level  numeric(14,3) not null default 0 check (reorder_level >= 0),
  primary key (project_id, material_id)
);

create table public.material_indents (                   -- FR-3.2, FR-3.3
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  activity_id    uuid not null,
  material_id    uuid not null references public.materials (id),
  qty            numeric(14,3) not null check (qty > 0),
  required_by    date not null,
  note           text,
  status         public.indent_status not null default 'submitted',
  requested_by   uuid not null default auth.uid() references public.profiles (id),
  requested_at   timestamptz not null default now(),
  decided_by     uuid references public.profiles (id),
  decided_at     timestamptz,
  decision_note  text,
  updated_at     timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, activity_id) references public.activities (project_id, id)
);
create index material_indents_status_idx on public.material_indents (project_id, status);

create table public.material_movements (                 -- FR-3.4, FR-3.5
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  material_id     uuid not null references public.materials (id),
  type            public.movement_type not null,
  qty             numeric(14,3) not null,               -- positive; adjustments may be negative
  movement_date   date not null default current_date,
  indent_id       uuid,
  activity_id     uuid,
  supplier        text,
  challan_number  text,
  unit_cost_paise bigint check (unit_cost_paise is null or unit_cost_paise >= 0),
  note            text,
  recorded_by     uuid not null default auth.uid() references public.profiles (id),
  created_at      timestamptz not null default now(),
  foreign key (project_id, indent_id)   references public.material_indents (project_id, id),
  foreign key (project_id, activity_id) references public.activities (project_id, id),
  check (type = 'adjustment' or qty > 0),
  check (type <> 'consumption' or activity_id is not null),
  check (type <> 'receipt' or indent_id is not null)
);
create index material_movements_idx on public.material_movements (project_id, material_id, movement_date);

-- ---------------------------------------------------------------------------
-- Site diary & labour (§3.10, §3.5)
-- ---------------------------------------------------------------------------
create table public.site_diary_entries (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  entry_date    date not null,
  weather       public.weather not null,
  weather_note  text,
  visitors      text,
  work_summary  text not null default '',
  status        public.diary_status not null default 'draft',
  author_id     uuid not null default auth.uid() references public.profiles (id),
  submitted_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (project_id, entry_date),
  unique (project_id, id)
);

create table public.diary_labour (                       -- workforce by trade = labour log (FR-5.1, FR-10.1)
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null,
  diary_id    uuid not null,
  trade       public.trade not null,
  vendor_id   uuid references public.vendors (id),
  headcount   integer not null check (headcount >= 0),
  foreign key (project_id, diary_id) references public.site_diary_entries (project_id, id) on delete cascade,
  unique nulls not distinct (diary_id, trade, vendor_id)
);

-- ---------------------------------------------------------------------------
-- Equipment (§3.11)
-- ---------------------------------------------------------------------------
create table public.equipment (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects (id) on delete cascade,
  name               text not null,                     -- "JCB 3DX #2"
  equipment_type     text not null,                     -- excavator, mixer, crane …
  ownership          public.ownership not null,
  supplier_vendor_id uuid references public.vendors (id),
  rental_start       date,
  rental_end         date check (rental_end is null or rental_start is null or rental_end >= rental_start),
  rate_paise         bigint check (rate_paise is null or rate_paise >= 0),
  rate_unit          public.rate_unit,
  phase_id           uuid,
  boq_item_id        uuid,                              -- FR-11.4 cost roll-up target
  maintenance_due    date,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (project_id, id),
  check (ownership = 'owned' or (rate_paise is not null and rate_unit is not null)),
  foreign key (project_id, phase_id)    references public.phases (project_id, id)    on delete set null (phase_id),
  foreign key (project_id, boq_item_id) references public.boq_items (project_id, id) on delete set null (boq_item_id)
);

create table public.equipment_usage (                    -- FR-11.2
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null,
  equipment_id  uuid not null,
  usage_date    date not null,
  hours_used    numeric(5,2) not null default 0 check (hours_used between 0 and 24),
  idle_hours    numeric(5,2) not null default 0 check (idle_hours between 0 and 24),
  idle_reason   public.idle_reason,
  idle_note     text,
  activity_id   uuid,
  logged_by     uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now(),
  unique (equipment_id, usage_date),
  check (hours_used + idle_hours <= 24),
  check (idle_hours = 0 or idle_reason is not null),
  foreign key (project_id, equipment_id) references public.equipment (project_id, id) on delete cascade,
  foreign key (project_id, activity_id)  references public.activities (project_id, id)
);

-- ---------------------------------------------------------------------------
-- Change orders (§3.12) — separate from baseline; applied to "current" fields
-- ---------------------------------------------------------------------------
create table public.change_orders (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.projects (id) on delete cascade,
  number                text not null,
  title                 text not null,
  kind                  public.co_kind not null,
  reason                text not null,
  description           text,
  phase_id              uuid,
  activity_id           uuid,
  vendor_id             uuid references public.vendors (id),     -- set when a contractor requests it
  cost_impact_paise     bigint not null default 0,               -- signed
  schedule_impact_days  integer not null default 0,              -- signed
  status                public.co_status not null default 'draft',
  requested_by          uuid not null default auth.uid() references public.profiles (id),
  submitted_at          timestamptz,
  decided_by            uuid references public.profiles (id),
  decided_at            timestamptz,
  decision_note         text,
  implemented_at        timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (project_id, number),
  unique (project_id, id),
  foreign key (project_id, phase_id)    references public.phases (project_id, id)     on delete set null (phase_id),
  foreign key (project_id, activity_id) references public.activities (project_id, id) on delete set null (activity_id)
);

create table public.change_order_boq_lines (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null,
  change_order_id   uuid not null,
  boq_item_id       uuid,                                  -- null = new BOQ item created on implement
  description       text not null,
  qty_delta         numeric(14,3) not null,
  rate_paise        bigint not null check (rate_paise >= 0),
  foreign key (project_id, change_order_id) references public.change_orders (project_id, id) on delete cascade,
  foreign key (project_id, boq_item_id)     references public.boq_items (project_id, id)
);

create table public.change_order_schedule_lines (
  project_id        uuid not null,
  change_order_id   uuid not null,
  activity_id       uuid not null,
  start_shift_days  integer not null default 0,
  end_shift_days    integer not null default 0,
  primary key (change_order_id, activity_id),
  foreign key (project_id, change_order_id) references public.change_orders (project_id, id) on delete cascade,
  foreign key (project_id, activity_id)     references public.activities (project_id, id)
);

-- ---------------------------------------------------------------------------
-- Documents & permits (§3.9, §3.13) — versioned
-- ---------------------------------------------------------------------------
create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  vendor_id        uuid references public.vendors (id),     -- FR-13.5 vendor-tagged docs
  category         public.doc_category not null,
  title            text not null,
  description      text,
  tags             text[] not null default '{}',
  current_version  integer not null default 0,
  created_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (project_id, id),
  search tsvector generated always as (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))) stored
);
create index documents_search_idx on public.documents using gin (search);

create table public.document_versions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null,
  document_id   uuid not null,
  version       integer not null default 0,                -- set by trigger
  storage_path  text not null unique,
  file_name     text not null,
  mime_type     text,
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  notes         text,
  uploaded_by   uuid not null default auth.uid() references public.profiles (id),
  uploaded_at   timestamptz not null default now(),
  unique (document_id, version),
  foreign key (project_id, document_id) references public.documents (project_id, id) on delete cascade
);

create table public.permits (                             -- FR-13.1–13.3
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects (id) on delete cascade,
  document_id        uuid,
  permit_type        text not null,                       -- building permission, fire NOC, OC …
  issuing_authority  text not null,
  reference_number   text,
  applied_on         date,
  approved_on        date,
  valid_until        date,
  status             public.permit_status not null default 'applied',
  reminder_days      integer check (reminder_days is null or reminder_days >= 0),   -- null = project default
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (approved_on is null or applied_on is null or approved_on >= applied_on),
  foreign key (project_id, document_id) references public.documents (project_id, id) on delete set null (document_id)
);
create index permits_expiry_idx on public.permits (valid_until) where status = 'approved';

-- ---------------------------------------------------------------------------
-- Warranty / defect liability (§3.15)
-- ---------------------------------------------------------------------------
create table public.dlp_terms (
  id                       uuid primary key default gen_random_uuid(),
  project_id               uuid not null references public.projects (id) on delete cascade,
  vendor_id                uuid not null references public.vendors (id),
  trade                    public.trade not null,
  work_order_id            uuid,
  dlp_start                date not null,
  dlp_end                  date not null check (dlp_end >= dlp_start),
  retention_paise          bigint not null default 0 check (retention_paise >= 0),
  release_requires_closure boolean not null default true,
  retention_released_on    date,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (project_id, vendor_id, trade),
  unique (project_id, id),
  foreign key (project_id, work_order_id) references public.work_orders (project_id, id)
);

create table public.warranty_items (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  vendor_id        uuid not null references public.vendors (id),
  activity_id      uuid,
  dlp_term_id      uuid,
  title            text not null,
  description      text,
  location         text,                                   -- "2nd floor, toilet 3"
  raised_on        date not null default current_date,
  raised_by        uuid not null default auth.uid() references public.profiles (id),
  status           public.warranty_status not null default 'reported',
  vendor_response  text,
  acknowledged_at  timestamptz,
  resolved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (project_id, activity_id) references public.activities (project_id, id) on delete set null (activity_id),
  foreign key (project_id, dlp_term_id) references public.dlp_terms (project_id, id)  on delete set null (dlp_term_id)
);
create index warranty_items_status_idx on public.warranty_items (project_id, status);

-- ---------------------------------------------------------------------------
-- Notifications (§3.7) & audit (FR-1.10, FR-8.3, NFR-8)
-- ---------------------------------------------------------------------------
create table public.notification_recipients (           -- FR-7.2
  project_id  uuid not null references public.projects (id) on delete cascade,
  kind        public.notification_kind not null,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  push        boolean not null default true,
  email       boolean not null default false,
  primary key (project_id, kind, user_id)
);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  project_id   uuid references public.projects (id) on delete cascade,
  kind         public.notification_kind not null,
  title        text not null,
  body         text,
  entity_type  text,
  entity_id    uuid,
  dedupe_key   text,                                       -- prevents duplicate daily alerts
  created_at   timestamptz not null default now(),
  read_at      timestamptz,
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc) where read_at is null;

create table public.audit_log (
  id              bigint generated always as identity primary key,
  project_id      uuid,
  table_name      text not null,
  row_id          text not null,
  action          text not null check (action in ('insert', 'update', 'delete')),
  actor_id        uuid,
  at              timestamptz not null default now(),
  changed_fields  text[],
  old_data        jsonb,
  new_data        jsonb
);
create index audit_log_project_idx on public.audit_log (project_id, at desc);
create index audit_log_row_idx     on public.audit_log (table_name, row_id, at desc);

-- =============================================================================
-- Triggers
-- =============================================================================

-- updated_at -----------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;

-- audit log (every insert/update/delete on business tables) --------------------
create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed
    from jsonb_object_keys(v_new) k
    where k <> 'updated_at' and v_new -> k is distinct from v_old -> k;
    if v_changed is null then return null; end if;            -- no-op update
  end if;

  insert into public.audit_log (project_id, table_name, row_id, action, actor_id, changed_fields, old_data, new_data)
  values (
    app.try_uuid(coalesce(v_row ->> 'project_id', case when tg_table_name = 'projects' then v_row ->> 'id' end)),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'work_order_id', v_row ->> 'project_id', ''),
    lower(tg_op),
    auth.uid(),
    v_changed,
    v_old,
    v_new
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'projects', 'project_members', 'vendors', 'phases', 'activities', 'activity_remarks', 'attachments',
    'work_orders', 'work_order_activities', 'vendor_ratings', 'boq_items', 'invoices', 'payment_milestones',
    'payments', 'materials', 'project_materials', 'material_indents', 'material_movements',
    'site_diary_entries', 'diary_labour', 'equipment', 'equipment_usage', 'change_orders',
    'change_order_boq_lines', 'change_order_schedule_lines', 'documents', 'document_versions', 'permits',
    'dlp_terms', 'warranty_items', 'notification_recipients'
  ]
  loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function app.audit_row()', t);
  end loop;
end $$;

-- activities: baseline immutable; site roles may only update progress fields (FR-1.4, FR-12.4)
create or replace function app.guard_activity() returns trigger
language plpgsql as $$
begin
  if auth.role() = 'service_role' then return new; end if;

  if new.baseline_start is distinct from old.baseline_start or new.baseline_end is distinct from old.baseline_end then
    raise exception 'Baseline dates cannot be changed; use a change order (FR-12.4)' using errcode = '42501';
  end if;

  if not app.is_manager(new.project_id) then
    if (to_jsonb(new) - array['actual_start', 'actual_end', 'progress', 'status', 'updated_at'])
       is distinct from
       (to_jsonb(old) - array['actual_start', 'actual_end', 'progress', 'status', 'updated_at']) then
      raise exception 'Site roles can only update actual dates, progress and status' using errcode = '42501';
    end if;
    if new.status = 'on_hold' and old.status <> 'on_hold' then
      raise exception 'Only the PM can put an activity on hold' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger guard_activity before update on public.activities
  for each row execute function app.guard_activity();

-- keep progress / status / actual dates consistent (same rules as the web app)
create or replace function app.normalize_activity() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.baseline_start := coalesce(new.baseline_start, new.planned_start);
    new.baseline_end   := coalesce(new.baseline_end, new.planned_end);
  end if;
  if new.actual_end is not null then new.progress := 100; end if;
  if new.progress = 100 then
    new.actual_start := coalesce(new.actual_start, current_date);
    new.actual_end   := coalesce(new.actual_end, greatest(current_date, new.actual_start));
    new.status       := 'completed';
  elsif new.status = 'completed' then
    new.status := 'in_progress';
  end if;
  if new.progress > 0 and new.actual_start is null then new.actual_start := current_date; end if;
  if new.status = 'not_started' and new.actual_start is not null then new.status := 'in_progress'; end if;
  return new;
end $$;
create trigger normalize_activity before insert or update on public.activities
  for each row execute function app.normalize_activity();

-- approvals are Founder's Office / PM only (PRD §2.2, §6) ------------------------
create or replace function app.guard_approval() returns trigger
language plpgsql as $$
declare
  v_states text[] := tg_argv::text[];                     -- statuses only a PM may set
begin
  if auth.role() = 'service_role' then return new; end if;
  if (tg_op = 'INSERT' or new.status is distinct from old.status)
     and new.status::text = any (v_states)
     and not app.has_role(new.project_id, 'pm') then
    raise exception 'Only the Founder''s Office / PM can set status "%"', new.status using errcode = '42501';
  end if;
  return new;
end $$;

create trigger guard_approval before insert or update on public.material_indents
  for each row execute function app.guard_approval('approved', 'rejected');
create trigger guard_approval before insert or update on public.invoices
  for each row execute function app.guard_approval('approved', 'rejected', 'partially_paid', 'paid');
create trigger guard_approval before insert or update on public.change_orders
  for each row execute function app.guard_approval('approved', 'rejected', 'implemented');
create trigger guard_approval before insert or update on public.payment_milestones
  for each row execute function app.guard_approval('approved', 'paid');

-- stamp who decided and when
create or replace function app.stamp_decision() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status and new.status::text in ('approved', 'rejected') then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end $$;
create trigger stamp_decision before update on public.material_indents
  for each row execute function app.stamp_decision();
create trigger stamp_decision before update on public.invoices
  for each row execute function app.stamp_decision();
create trigger stamp_decision before update on public.change_orders
  for each row execute function app.stamp_decision();

-- payment milestones auto-"Due" when their phase/activity completes (FR-14.2) -----
create or replace function app.flag_due_milestones() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ms record;
begin
  if new.status <> 'completed' or old.status = 'completed' then return null; end if;

  for v_ms in
    update public.payment_milestones m
       set status = 'due', due_at = now(), triggered_progress = 100
     where m.status = 'not_due'
       and (m.trigger_activity_id = new.id
            or (m.trigger_phase_id = new.phase_id
                and not exists (select 1 from public.activities a
                                where a.phase_id = new.phase_id and a.status <> 'completed')))
    returning m.id, m.project_id, m.label
  loop
    insert into public.notifications (user_id, project_id, kind, title, body, entity_type, entity_id, dedupe_key)
    select pm.user_id, v_ms.project_id, 'payment_due', 'Payment milestone due', v_ms.label,
           'payment_milestone', v_ms.id, 'ms-due-' || v_ms.id
      from public.project_members pm
     where pm.project_id = v_ms.project_id and pm.role = 'pm'
    on conflict (user_id, dedupe_key) do nothing;
  end loop;
  return null;
end $$;
create trigger flag_due_milestones after update on public.activities
  for each row execute function app.flag_due_milestones();

-- document versions: auto-number and bump current_version (FR-13.4) -------------
create or replace function app.next_document_version() returns trigger
language plpgsql as $$
begin
  select coalesce(max(v.version), 0) + 1 into new.version
    from public.document_versions v where v.document_id = new.document_id;
  update public.documents set current_version = new.version where id = new.document_id;
  return new;
end $$;
create trigger next_document_version before insert on public.document_versions
  for each row execute function app.next_document_version();

-- warranty: contractors may only write their response & status (FR-15.2) --------
create or replace function app.guard_warranty() returns trigger
language plpgsql as $$
begin
  if auth.role() = 'service_role' or app.is_manager(new.project_id) then return new; end if;
  if app.my_role(new.project_id) = 'contractor' then
    if (to_jsonb(new) - array['status', 'vendor_response', 'acknowledged_at', 'resolved_at', 'updated_at'])
       is distinct from
       (to_jsonb(old) - array['status', 'vendor_response', 'acknowledged_at', 'resolved_at', 'updated_at']) then
      raise exception 'Contractors can only update the status and response' using errcode = '42501';
    end if;
    if new.status = 'acknowledged' and new.acknowledged_at is null then new.acknowledged_at := now(); end if;
    if new.status = 'resolved' and new.resolved_at is null then new.resolved_at := now(); end if;
  end if;
  return new;
end $$;
create trigger guard_warranty before update on public.warranty_items
  for each row execute function app.guard_warranty();

-- new auth user → profile row ----------------------------------------------------
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, new.phone, 'User'), '@', 1)),
          new.email, new.phone)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- =============================================================================
-- Reporting views (run with the caller's RLS: security_invoker)
-- =============================================================================
create view public.material_stock with (security_invoker = true) as
select m.project_id, m.material_id,
       sum(case m.type when 'consumption' then -m.qty else m.qty end) as on_hand,
       coalesce(pm.reorder_level, 0) as reorder_level,
       sum(case m.type when 'consumption' then -m.qty else m.qty end) < coalesce(pm.reorder_level, 0) as is_low
from public.material_movements m
left join public.project_materials pm on pm.project_id = m.project_id and pm.material_id = m.material_id
group by m.project_id, m.material_id, pm.reorder_level;

create view public.phase_progress with (security_invoker = true) as
select a.project_id, a.phase_id,
       count(*)                                                        as activities,
       count(*) filter (where a.status = 'completed')                  as completed,
       round(sum(a.progress * (a.planned_end - a.planned_start + 1))
             / nullif(sum(a.planned_end - a.planned_start + 1), 0), 1)  as weighted_progress,
       min(a.planned_start) as planned_start,
       max(a.planned_end)   as planned_end
from public.activities a
group by a.project_id, a.phase_id;

create view public.boq_actuals with (security_invoker = true) as
select b.id as boq_item_id, b.project_id, b.trade, b.phase_id,
       b.baseline_amount_paise, b.current_amount_paise,
       coalesce(sum(i.amount_paise) filter (where i.status in ('approved', 'partially_paid', 'paid')), 0) as actual_paise,
       round(100.0 * coalesce(sum(i.amount_paise) filter (where i.status in ('approved', 'partially_paid', 'paid')), 0)
             / nullif(b.current_amount_paise, 0), 1) as utilised_pct
from public.boq_items b
left join public.invoices i on i.boq_item_id = b.id
group by b.id;

create view public.vendor_balances with (security_invoker = true) as
select i.project_id, i.vendor_id,
       sum(i.amount_paise + i.tax_paise)                                                     as invoiced_paise,
       sum(i.amount_paise + i.tax_paise) filter (where i.status in ('approved', 'partially_paid', 'paid')) as approved_paise,
       coalesce((select sum(p.amount_paise) from public.payments p
                 where p.project_id = i.project_id and p.vendor_id = i.vendor_id), 0)       as paid_paise
from public.invoices i
group by i.project_id, i.vendor_id;

-- =============================================================================
-- Row Level Security (PRD §6)
--   manager = PM or Admin of the project (platform admins count as Admin)
--   "own"   = assigned engineer / the contractor's vendor
-- =============================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all functions in schema app from public, anon;
grant usage on schema app to authenticated;
grant usage on schema app to service_role;
grant execute on all functions in schema app to authenticated, service_role;

-- Managers have full read/write on every project-scoped table (approvals still go
-- through guard_approval, which only lets the PM approve).
do $$
declare t text;
begin
  foreach t in array array[
    'phases', 'activities', 'activity_remarks', 'attachments', 'work_orders', 'work_order_activities',
    'vendor_ratings', 'boq_items', 'invoices', 'payment_milestones', 'payments', 'project_materials',
    'material_indents', 'material_movements', 'site_diary_entries', 'diary_labour', 'equipment',
    'equipment_usage', 'change_orders', 'change_order_boq_lines', 'change_order_schedule_lines',
    'documents', 'document_versions', 'permits', 'dlp_terms', 'warranty_items', 'notification_recipients'
  ]
  loop
    execute format('create policy managers_all on public.%I for all to authenticated
                    using (app.is_manager(project_id)) with check (app.is_manager(project_id))', t);
  end loop;
end $$;

-- profiles: see yourself and people on your projects; edit only yourself
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or app.is_platform_admin() or exists (
    select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
    where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_platform_admin = app.is_platform_admin());
create policy profiles_admin on public.profiles for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());

-- projects & membership
create policy projects_read   on public.projects for select to authenticated using (app.is_member(id));
create policy projects_admin  on public.projects for all    to authenticated using (app.is_platform_admin()) with check (app.is_platform_admin());
create policy projects_manage on public.projects for update to authenticated using (app.is_manager(id)) with check (app.is_manager(id));
create policy members_read    on public.project_members for select to authenticated using (app.is_member(project_id));
create policy members_admin   on public.project_members for all    to authenticated
  using (app.has_role(project_id, 'admin')) with check (app.has_role(project_id, 'admin'));   -- FR-8.2

-- vendors (company-wide): managers anywhere edit; SE sees assigned; contractor sees own
create policy vendors_manage on public.vendors for all to authenticated
  using (app.is_platform_admin() or exists (select 1 from public.project_members m
         where m.user_id = auth.uid() and m.role in ('pm', 'admin')))
  with check (app.is_platform_admin() or exists (select 1 from public.project_members m
         where m.user_id = auth.uid() and m.role in ('pm', 'admin')));
create policy vendors_read_own on public.vendors for select to authenticated using (
  exists (select 1 from public.project_members m where m.user_id = auth.uid() and m.vendor_id = vendors.id)
  or exists (select 1 from public.activities a where a.engineer_id = auth.uid() and a.vendor_id = vendors.id));

-- materials master: everyone on a project reads; managers write
create policy materials_read   on public.materials for select to authenticated
  using (exists (select 1 from public.project_members m where m.user_id = auth.uid()) or app.is_platform_admin());
create policy materials_manage on public.materials for all to authenticated
  using (app.is_platform_admin() or exists (select 1 from public.project_members m where m.user_id = auth.uid() and m.role in ('pm', 'admin')))
  with check (app.is_platform_admin() or exists (select 1 from public.project_members m where m.user_id = auth.uid() and m.role in ('pm', 'admin')));

-- schedule: site roles see & update own activities (FR-1.4, FR-1.8)
create policy activities_site_read   on public.activities for select to authenticated using (app.owns_activity(id));
create policy activities_site_update on public.activities for update to authenticated
  using (app.owns_activity(id)) with check (app.owns_activity(id));
create policy phases_read on public.phases for select to authenticated using (app.is_member(project_id));
create policy remarks_read   on public.activity_remarks for select to authenticated using (app.owns_activity(activity_id));
create policy remarks_insert on public.activity_remarks for insert to authenticated
  with check (app.owns_activity(activity_id) and created_by = auth.uid());

-- attachments: members upload; read what you can see (entity checks done in the app layer)
create policy attachments_read   on public.attachments for select to authenticated using (app.is_member(project_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (app.is_member(project_id) and uploaded_by = auth.uid());

-- budget: SE views all; contractor views own vendor; SE & contractor submit invoices (FR-2.3)
create policy boq_read_se on public.boq_items for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy boq_read_con on public.boq_items for select to authenticated using (
  app.has_role(project_id, 'contractor') and exists (
    select 1 from public.activities a where a.id = boq_items.activity_id and a.vendor_id = app.my_vendor(project_id)));
create policy invoices_read_se  on public.invoices for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy invoices_read_con on public.invoices for select to authenticated using (vendor_id = app.my_vendor(project_id));
create policy invoices_submit   on public.invoices for insert to authenticated with check (
  status = 'submitted' and submitted_by = auth.uid()
  and (app.has_role(project_id, 'site_engineer') or vendor_id = app.my_vendor(project_id)));
create policy work_orders_read_con on public.work_orders for select to authenticated using (vendor_id = app.my_vendor(project_id));
create policy milestones_read_con on public.payment_milestones for select to authenticated using (
  exists (select 1 from public.work_orders w where w.id = payment_milestones.work_order_id and w.vendor_id = app.my_vendor(w.project_id)));
create policy payments_read_con on public.payments for select to authenticated using (vendor_id = app.my_vendor(project_id));

-- materials: indents by SE/contractor, receipts & consumption by SE (FR-3.2–3.5)
create policy project_materials_read on public.project_materials for select to authenticated using (app.is_member(project_id));
create policy indents_read_se   on public.material_indents for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy indents_read_own  on public.material_indents for select to authenticated using (requested_by = auth.uid());
create policy indents_request   on public.material_indents for insert to authenticated with check (
  status = 'submitted' and requested_by = auth.uid()
  and app.has_role(project_id, 'site_engineer', 'contractor') and app.owns_activity(activity_id));
create policy indents_cancel_own on public.material_indents for update to authenticated
  using (requested_by = auth.uid() and status = 'submitted') with check (requested_by = auth.uid() and status = 'cancelled');
create policy movements_read_site on public.material_movements for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy movements_log on public.material_movements for insert to authenticated with check (
  app.has_role(project_id, 'site_engineer') and recorded_by = auth.uid() and type in ('receipt', 'consumption'));

-- site diary: SE writes own entries, everyone on the project reads (FR-10.x, §6)
create policy diary_read   on public.site_diary_entries for select to authenticated using (app.is_member(project_id));
create policy diary_write  on public.site_diary_entries for insert to authenticated
  with check (app.has_role(project_id, 'site_engineer') and author_id = auth.uid());
create policy diary_update on public.site_diary_entries for update to authenticated
  using (author_id = auth.uid() and app.has_role(project_id, 'site_engineer'))
  with check (author_id = auth.uid());
create policy labour_read  on public.diary_labour for select to authenticated using (app.is_member(project_id));
create policy labour_write on public.diary_labour for all to authenticated
  using (exists (select 1 from public.site_diary_entries d where d.id = diary_labour.diary_id and d.author_id = auth.uid()))
  with check (exists (select 1 from public.site_diary_entries d where d.id = diary_labour.diary_id and d.author_id = auth.uid()));

-- equipment: SE views register and logs usage; contractors have no access (§6)
create policy equipment_read_se on public.equipment for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy usage_read_se     on public.equipment_usage for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy usage_log_se      on public.equipment_usage for insert to authenticated
  with check (app.has_role(project_id, 'site_engineer') and logged_by = auth.uid());
create policy usage_fix_own     on public.equipment_usage for update to authenticated
  using (logged_by = auth.uid() and usage_date >= current_date - 2) with check (logged_by = auth.uid());

-- change orders: contractors request & view own (§6)
create policy co_read_con    on public.change_orders for select to authenticated using (vendor_id = app.my_vendor(project_id));
create policy co_request_con on public.change_orders for insert to authenticated with check (
  app.has_role(project_id, 'contractor') and vendor_id = app.my_vendor(project_id)
  and status in ('draft', 'submitted') and requested_by = auth.uid());

-- documents & permits: SE reads all; contractor reads own vendor's docs (§6)
create policy documents_read_se  on public.documents for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy documents_read_con on public.documents for select to authenticated using (vendor_id = app.my_vendor(project_id));
create policy versions_read on public.document_versions for select to authenticated using (
  exists (select 1 from public.documents d where d.id = document_versions.document_id));   -- inherits documents RLS
create policy permits_read_se on public.permits for select to authenticated using (app.has_role(project_id, 'site_engineer'));

-- warranty: SE logs items; contractor sees & responds to own (FR-15.1, 15.2)
create policy warranty_read_se  on public.warranty_items for select to authenticated using (app.has_role(project_id, 'site_engineer'));
create policy warranty_log_se   on public.warranty_items for insert to authenticated
  with check (app.has_role(project_id, 'site_engineer') and raised_by = auth.uid() and status = 'reported');
create policy warranty_read_con on public.warranty_items for select to authenticated using (vendor_id = app.my_vendor(project_id));
create policy warranty_respond  on public.warranty_items for update to authenticated
  using (vendor_id = app.my_vendor(project_id)) with check (vendor_id = app.my_vendor(project_id));
create policy dlp_read_con on public.dlp_terms for select to authenticated using (vendor_id = app.my_vendor(project_id));

-- notifications: your own only
create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- audit: managers read their projects' trail; nobody edits it
create policy audit_read on public.audit_log for select to authenticated using (app.is_manager(project_id));
revoke insert, update, delete on public.audit_log from authenticated;

-- =============================================================================
-- Storage: private bucket, path = <project_id>/...
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 52428800)         -- 50 MB per file
on conflict (id) do nothing;

create policy "project files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and app.is_member(app.try_uuid((storage.foldername(name))[1])));
create policy "project files: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and app.is_member(app.try_uuid((storage.foldername(name))[1])));
create policy "project files: managers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and app.is_manager(app.try_uuid((storage.foldername(name))[1])));
