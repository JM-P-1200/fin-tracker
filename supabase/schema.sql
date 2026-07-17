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
  created_at  timestamptz not null default now()
);

-- Scanned/uploaded receipts (source documents)
create table if not exists public.receipts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  vendor       text,
  receipt_date date,
  total        numeric(14, 2) not null default 0,
  category     text,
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
  date        date not null default current_date,
  created_at  timestamptz not null default now()
);

create index if not exists idx_receipts_user        on public.receipts (user_id, receipt_date);
create index if not exists idx_transactions_user    on public.transactions (user_id, date);
create index if not exists idx_transactions_receipt on public.transactions (receipt_id);
create index if not exists idx_handouts_user        on public.handouts (user_id, date);
create index if not exists idx_person_expenses_user on public.person_expenses (user_id, date);
create index if not exists idx_people_user          on public.people (user_id);

-- ============================================================
-- Row Level Security — every user sees only their own rows
-- ============================================================

alter table public.people          enable row level security;
alter table public.receipts        enable row level security;
alter table public.transactions    enable row level security;
alter table public.handouts        enable row level security;
alter table public.person_expenses enable row level security;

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

create policy "receipts read own" on storage.objects for select
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts write own" on storage.objects for insert
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts update own" on storage.objects for update
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "receipts delete own" on storage.objects for delete
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
