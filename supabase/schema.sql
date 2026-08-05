-- Fin Tracker — Supabase schema
-- Run this in the Supabase Dashboard -> SQL Editor (one time per project).

-- ============================================================
-- Tables
-- ============================================================

-- People you hand money to (spouse, kids, staff, errand runners, ...)
create table if not exists public.people (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  note        text,
  account_email text,
  account_user_id uuid references auth.users (id) on delete set null,
  access_enabled boolean not null default false,
  position text not null default 'Member',
  is_admin boolean not null default false,
  can_view_balance boolean not null default true,
  can_view_handouts boolean not null default true,
  can_view_expenses boolean not null default true,
  can_add_expenses boolean not null default true,
  can_manage_people boolean not null default false,
  can_scan_receipts boolean not null default false,
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

-- Owner-managed application preferences.
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  categories text[] not null default array[
    'Food & Groceries', 'Transportation', 'Utilities', 'Household',
    'Health', 'Education', 'Business', 'Personal', 'Other'
  ],
  subcategories jsonb not null default '{}'::jsonb,
  hide_money_on_hand boolean not null default false,
  google_sheet_id text,
  google_sheet_last_sync_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Normalized category catalog used by every expense form.
create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create table if not exists public.finance_subcategories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null references public.finance_categories (id) on delete cascade,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (category_id, name)
);

-- Projects group delegated budgets without changing the underlying handout and
-- expense history. Allocations are commitments; handouts remain actual cash transfers.
create table if not exists public.finance_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  budget numeric(14, 2) not null default 0 check (budget >= 0),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.project_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.finance_projects (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, person_id)
);

-- Shared management links. These point to the existing person row, so enabling
-- a co-manager never copies, moves, or resets that person's financial history.
create table if not exists public.people_managers (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  manager_email text not null,
  manager_user_id uuid references auth.users (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Scanned/uploaded receipts (source documents)
create table if not exists public.receipts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  vendor       text,
  receipt_date date,
  total        numeric(14, 2) not null default 0,
  category     text,
  subcategories text[] not null default '{}',
  subcategory_breakdown jsonb not null default '[]'::jsonb,
  person_id uuid references public.people (id) on delete cascade,
  image_path   text,           -- path inside the "receipts" storage bucket
  items        jsonb not null default '[]'::jsonb,  -- [{ name, qty, price }]
  ocr_text     text,           -- raw OCR output kept for auditing
  created_at   timestamptz not null default now()
);

-- Your personal money movements. Money on hand is derived from these:
--   cash_in    -> adds to money on hand
--   expense    -> subtracts (a saved receipt auto-creates one of these)
--   adjustment -> signed amount to correct the balance
create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null check (type in ('cash_in', 'expense', 'adjustment')),
  amount      numeric(14, 2) not null,
  description text,
  category    text,
  subcategories text[] not null default '{}',
  subcategory_breakdown jsonb not null default '[]'::jsonb,
  date        date not null default current_date,
  receipt_id  uuid references public.receipts (id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- Money handed to a person (subtracts from your money on hand)
create table if not exists public.handouts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  person_id   uuid not null references public.people (id) on delete cascade,
  amount      numeric(14, 2) not null check (amount > 0),
  date        date not null default current_date,
  note        text,
  created_at  timestamptz not null default now()
);

-- What that person spent out of the money handed to them
create table if not exists public.person_expenses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  person_id   uuid not null references public.people (id) on delete cascade,
  amount      numeric(14, 2) not null check (amount > 0),
  description text,
  category    text,
  subcategories text[] not null default '{}',
  subcategory_breakdown jsonb not null default '[]'::jsonb,
  receipt_id uuid references public.receipts (id) on delete cascade,
  date        date not null default current_date,
  created_at  timestamptz not null default now()
);

create index if not exists idx_receipts_user        on public.receipts (user_id, receipt_date);
create index if not exists idx_transactions_user    on public.transactions (user_id, date);
create index if not exists idx_transactions_receipt on public.transactions (receipt_id);
create index if not exists idx_handouts_user        on public.handouts (user_id, date);
create index if not exists idx_person_expenses_user on public.person_expenses (user_id, date);
create index if not exists idx_people_user          on public.people (user_id);
create unique index if not exists idx_people_managers_email
  on public.people_managers (person_id, manager_email);
create index if not exists idx_people_managers_user on public.people_managers (manager_user_id);
create index if not exists idx_projects_user on public.finance_projects (user_id, status);
create index if not exists idx_allocations_project on public.project_allocations (project_id, person_id);

-- Migrate existing array/json presets into the normalized catalog without
-- changing any category text already stored on historical expenses.
insert into public.finance_categories (user_id, name, sort_order)
select settings.user_id, category.name, (category.ordinality - 1)::integer
from public.user_settings settings
cross join lateral unnest(settings.categories) with ordinality as category(name, ordinality)
on conflict (user_id, name) do nothing;

insert into public.finance_subcategories (user_id, category_id, name, sort_order)
select settings.user_id, category.id, subcategory.name, (subcategory.ordinality - 1)::integer
from public.user_settings settings
join public.finance_categories category on category.user_id = settings.user_id
cross join lateral jsonb_array_elements_text(coalesce(settings.subcategories -> category.name, '[]'::jsonb)) with ordinality as subcategory(name, ordinality)
on conflict (category_id, name) do nothing;
-- Safe to re-run on projects created with an earlier version of this schema.
alter table public.people add column if not exists account_email text;
alter table public.people add column if not exists account_user_id uuid references auth.users (id) on delete set null;
alter table public.people add column if not exists access_enabled boolean not null default false;
alter table public.people add column if not exists position text not null default 'Member';
alter table public.people add column if not exists is_admin boolean not null default false;
alter table public.people add column if not exists can_view_balance boolean not null default true;
alter table public.people add column if not exists can_view_handouts boolean not null default true;
alter table public.people add column if not exists can_view_expenses boolean not null default true;
alter table public.people add column if not exists can_add_expenses boolean not null default true;
alter table public.people add column if not exists can_manage_people boolean not null default false;
alter table public.people add column if not exists can_scan_receipts boolean not null default false;
alter table public.people add column if not exists archived_at timestamptz;
alter table public.transactions add column if not exists subcategories text[] not null default '{}';
alter table public.transactions add column if not exists subcategory_breakdown jsonb not null default '[]'::jsonb;
alter table public.receipts add column if not exists subcategories text[] not null default '{}';
alter table public.receipts add column if not exists subcategory_breakdown jsonb not null default '[]'::jsonb;
alter table public.receipts add column if not exists person_id uuid references public.people (id) on delete cascade;
alter table public.person_expenses add column if not exists subcategories text[] not null default '{}';
alter table public.person_expenses add column if not exists subcategory_breakdown jsonb not null default '[]'::jsonb;
alter table public.person_expenses add column if not exists receipt_id uuid references public.receipts (id) on delete cascade;
alter table public.user_settings add column if not exists hide_money_on_hand boolean not null default false;
alter table public.user_settings add column if not exists google_sheet_id text;
alter table public.user_settings add column if not exists google_sheet_last_sync_at timestamptz;
alter table public.handouts add column if not exists project_id uuid references public.finance_projects (id) on delete set null;
alter table public.person_expenses add column if not exists project_id uuid references public.finance_projects (id) on delete set null;
alter table public.receipts add column if not exists project_id uuid references public.finance_projects (id) on delete set null;
alter table public.transactions add column if not exists project_id uuid references public.finance_projects (id) on delete set null;
create unique index if not exists idx_people_account_email
  on public.people (lower(account_email)) where account_email is not null and access_enabled;

-- ============================================================
-- Row Level Security — every user sees only their own rows
-- ============================================================

alter table public.people          enable row level security;
alter table public.receipts        enable row level security;
alter table public.transactions    enable row level security;
alter table public.handouts        enable row level security;
alter table public.person_expenses enable row level security;
alter table public.user_settings   enable row level security;
alter table public.people_managers enable row level security;
alter table public.finance_categories enable row level security;
alter table public.finance_subcategories enable row level security;
alter table public.finance_projects enable row level security;
alter table public.project_allocations enable row level security;

do $$
declare t text;
begin
  foreach t in array array['finance_categories', 'finance_subcategories', 'finance_projects', 'project_allocations']
  loop
    execute format('drop policy if exists "own rows select" on public.%I', t);
    execute format('drop policy if exists "own rows insert" on public.%I', t);
    execute format('drop policy if exists "own rows update" on public.%I', t);
    execute format('drop policy if exists "own rows delete" on public.%I', t);
    execute format('create policy "own rows select" on public.%I for select using (auth.uid() = user_id)', t);
    execute format('create policy "own rows insert" on public.%I for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "own rows update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "own rows delete" on public.%I for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Security-definer helper avoids recursive RLS checks when shared rows query
-- people_managers from policies on people and their financial records.
create or replace function public.can_manage_person(target_person_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.people_managers pm
    where pm.person_id = target_person_id
      and pm.manager_user_id = auth.uid() and pm.active
  );
$$;
revoke all on function public.can_manage_person(uuid) from public;
grant execute on function public.can_manage_person(uuid) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['people', 'receipts', 'transactions', 'handouts', 'person_expenses']
  loop
    execute format('drop policy if exists "own rows select" on public.%I', t);
    execute format('drop policy if exists "own rows insert" on public.%I', t);
    execute format('drop policy if exists "own rows update" on public.%I', t);
    execute format('drop policy if exists "own rows delete" on public.%I', t);
    execute format(
      'create policy "own rows select" on public.%I for select using (auth.uid() = user_id)', t);
    execute format(
      'create policy "own rows insert" on public.%I for insert with check (auth.uid() = user_id)', t);
    execute format(
      'create policy "own rows update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format(
      'create policy "own rows delete" on public.%I for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

drop policy if exists "owner manages sharing" on public.people_managers;
drop policy if exists "manager reads sharing" on public.people_managers;
create policy "owner manages sharing" on public.people_managers for all
  using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "manager reads sharing" on public.people_managers for select
  using (manager_user_id = auth.uid());

drop policy if exists "co-manager select" on public.people;
drop policy if exists "co-manager update" on public.people;
create policy "co-manager select" on public.people for select
  using (public.can_manage_person(id));
create policy "co-manager update" on public.people for update
  using (public.can_manage_person(id)) with check (public.can_manage_person(id));

drop policy if exists "co-manager select" on public.handouts;
drop policy if exists "co-manager insert" on public.handouts;
drop policy if exists "co-manager update" on public.handouts;
create policy "co-manager select" on public.handouts for select using (public.can_manage_person(person_id));
create policy "co-manager insert" on public.handouts for insert
  with check (public.can_manage_person(person_id) and exists (select 1 from public.people p where p.id = person_id and p.user_id = handouts.user_id));
create policy "co-manager update" on public.handouts for update
  using (public.can_manage_person(person_id)) with check (public.can_manage_person(person_id));

drop policy if exists "co-manager select" on public.person_expenses;
drop policy if exists "co-manager insert" on public.person_expenses;
drop policy if exists "co-manager update" on public.person_expenses;
create policy "co-manager select" on public.person_expenses for select using (public.can_manage_person(person_id));
create policy "co-manager insert" on public.person_expenses for insert
  with check (public.can_manage_person(person_id) and exists (select 1 from public.people p where p.id = person_id and p.user_id = person_expenses.user_id));
create policy "co-manager update" on public.person_expenses for update
  using (public.can_manage_person(person_id)) with check (public.can_manage_person(person_id));

drop policy if exists "co-manager select" on public.receipts;
drop policy if exists "co-manager insert" on public.receipts;
create policy "co-manager select" on public.receipts for select using (person_id is not null and public.can_manage_person(person_id));
create policy "co-manager insert" on public.receipts for insert
  with check (person_id is not null and public.can_manage_person(person_id) and exists (select 1 from public.people p where p.id = person_id and p.user_id = receipts.user_id));

-- A person can see their own profile, handouts, and expenses. They can also
-- record expenses against their own balance, but cannot see the owner's other data.
drop policy if exists "linked person select" on public.people;
create policy "linked person select" on public.people for select
  using (account_user_id = auth.uid());

drop policy if exists "linked person select" on public.handouts;
create policy "linked person select" on public.handouts for select
  using (exists (
    select 1 from public.people p
    where p.id = person_id and p.access_enabled and p.can_view_handouts
      and p.account_user_id = auth.uid()
  ));

drop policy if exists "linked person select" on public.person_expenses;
create policy "linked person select" on public.person_expenses for select
  using (exists (
    select 1 from public.people p
    where p.id = person_id and p.access_enabled and p.can_view_expenses
      and p.account_user_id = auth.uid()
  ));

drop policy if exists "linked person insert" on public.person_expenses;
create policy "linked person insert" on public.person_expenses for insert
  with check (exists (
    select 1 from public.people p
    where p.id = person_id
      and p.user_id = person_expenses.user_id
      and p.access_enabled
      and (p.can_add_expenses or p.can_scan_receipts)
      and p.account_user_id = auth.uid()
  ));

drop policy if exists "linked person receipt select" on public.receipts;
drop policy if exists "linked person receipt insert" on public.receipts;
create policy "linked person receipt select" on public.receipts for select
  using (exists (
    select 1 from public.people p
    where p.id = person_id and p.account_user_id = auth.uid()
      and p.access_enabled and (p.can_view_expenses or p.can_scan_receipts)
  ));
create policy "linked person receipt insert" on public.receipts for insert
  with check (exists (
    select 1 from public.people p
    where p.id = person_id and p.user_id = receipts.user_id
      and p.account_user_id = auth.uid() and p.access_enabled and p.can_scan_receipts
  ));

drop policy if exists "owner settings select" on public.user_settings;
drop policy if exists "owner settings insert" on public.user_settings;
drop policy if exists "owner settings update" on public.user_settings;
drop policy if exists "linked person settings select" on public.user_settings;

create policy "owner settings select" on public.user_settings for select
  using (auth.uid() = user_id);
create policy "owner settings insert" on public.user_settings for insert
  with check (auth.uid() = user_id);
create policy "owner settings update" on public.user_settings for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "linked person settings select" on public.user_settings for select
  using (exists (
    select 1 from public.people p
    where p.user_id = user_settings.user_id and p.account_user_id = auth.uid()
  ));

drop policy if exists "linked person catalog select" on public.finance_categories;
drop policy if exists "linked person catalog select" on public.finance_subcategories;
create policy "linked person catalog select" on public.finance_categories for select
  using (exists (
    select 1 from public.people p
    where p.user_id = finance_categories.user_id and p.account_user_id = auth.uid()
  ));
create policy "linked person catalog select" on public.finance_subcategories for select
  using (exists (
    select 1 from public.people p
    where p.user_id = finance_subcategories.user_id and p.account_user_id = auth.uid()
  ));

-- Called after login/signup. It links a person's auth account to the access
-- email assigned by the owner without exposing any privileged key to the app.
create or replace function public.link_my_person_access()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare linked_count integer;
begin
  update public.people
  set account_user_id = auth.uid()
  where access_enabled
    and account_email is not null
    and lower(account_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and (account_user_id is null or account_user_id = auth.uid());
  get diagnostics linked_count = row_count;
  return linked_count;
end;
$$;

revoke all on function public.link_my_person_access() from public;
grant execute on function public.link_my_person_access() to authenticated;

create or replace function public.link_my_people_management()
returns integer language plpgsql security definer set search_path = public
as $$
declare linked_count integer;
begin
  update public.people_managers
  set manager_user_id = auth.uid()
  where active and lower(manager_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and (manager_user_id is null or manager_user_id = auth.uid());
  get diagnostics linked_count = row_count;
  return linked_count;
end;
$$;
revoke all on function public.link_my_people_management() from public;
grant execute on function public.link_my_people_management() to authenticated;

-- ============================================================
-- Storage bucket for receipt images
-- ============================================================

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- Each user can only touch files under their own folder: <user_id>/<file>
drop policy if exists "receipts read own"   on storage.objects;
drop policy if exists "receipts write own"  on storage.objects;
drop policy if exists "receipts update own" on storage.objects;
drop policy if exists "receipts delete own" on storage.objects;
drop policy if exists "receipts linked person read" on storage.objects;

create policy "receipts read own" on storage.objects for select
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts linked person read" on storage.objects for select
  using (bucket_id = 'receipts' and exists (
    select 1 from public.receipts r
    join public.people p on p.id = r.person_id
    where r.image_path = name
      and ((p.account_user_id = auth.uid() and p.access_enabled and (p.can_view_expenses or p.can_scan_receipts))
        or public.can_manage_person(p.id))
  ));

create policy "receipts write own" on storage.objects for insert
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts update own" on storage.objects for update
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts delete own" on storage.objects for delete
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
