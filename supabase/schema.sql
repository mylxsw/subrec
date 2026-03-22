create extension if not exists pgcrypto;

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (tenant_id, user_id)
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  vendor text not null,
  category text not null,
  plan text not null,
  amount numeric(12, 2) not null,
  currency text not null default 'USD',
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly', 'quarterly', 'weekly', 'one_time')),
  renewal_date date,
  start_date date not null,
  status text not null check (status in ('active', 'trial', 'paused', 'cancelled')),
  payment_method text not null,
  notes text not null default '',
  balance numeric(12, 2),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.subscriptions
  add column if not exists balance numeric(12, 2);

alter table public.subscriptions
  alter column renewal_date drop not null;

alter table public.subscriptions
  drop constraint if exists subscriptions_billing_cycle_check;

alter table public.subscriptions
  add constraint subscriptions_billing_cycle_check
  check (billing_cycle in ('monthly', 'yearly', 'quarterly', 'weekly', 'one_time'));

alter table public.subscriptions
  drop constraint if exists subscriptions_amount_check;

alter table public.subscriptions
  drop constraint if exists subscriptions_amount_nonnegative_check;

alter table public.subscriptions
  add constraint subscriptions_amount_nonnegative_check check (amount >= 0);

alter table public.subscriptions
  drop constraint if exists subscriptions_balance_nonnegative_check;

alter table public.subscriptions
  add constraint subscriptions_balance_nonnegative_check
  check (balance is null or balance >= 0);

create index if not exists tenant_memberships_user_id_idx on public.tenant_memberships (user_id);
create index if not exists subscriptions_tenant_id_idx on public.subscriptions (tenant_id);
create index if not exists subscriptions_tenant_renewal_idx on public.subscriptions (tenant_id, renewal_date);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_tenants_updated_at on public.tenants;
create trigger set_tenants_updated_at
before update on public.tenants
for each row
execute procedure public.set_updated_at();

drop trigger if exists set_tenant_memberships_updated_at on public.tenant_memberships;
create trigger set_tenant_memberships_updated_at
before update on public.tenant_memberships
for each row
execute procedure public.set_updated_at();

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
before update on public.subscriptions
for each row
execute procedure public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_tenant_id uuid;
  workspace_name text;
begin
  workspace_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'workspace_name'), ''),
    concat(split_part(coalesce(new.email, 'workspace'), '@', 1), ' workspace')
  );

  insert into public.tenants (name, created_by)
  values (workspace_name, new.id)
  returning id into new_tenant_id;

  insert into public.tenant_memberships (tenant_id, user_id, role)
  values (new_tenant_id, new.id, 'owner');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row
execute procedure public.handle_new_user();

alter table public.tenants enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.subscriptions enable row level security;

drop policy if exists "tenant members can read tenants" on public.tenants;
create policy "tenant members can read tenants"
on public.tenants
for select
to authenticated
using (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = tenants.id
      and tenant_memberships.user_id = auth.uid()
  )
);

drop policy if exists "tenant members can read memberships" on public.tenant_memberships;
create policy "tenant members can read memberships"
on public.tenant_memberships
for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "tenant members can read subscriptions" on public.subscriptions;
create policy "tenant members can read subscriptions"
on public.subscriptions
for select
to authenticated
using (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = subscriptions.tenant_id
      and tenant_memberships.user_id = auth.uid()
  )
);

drop policy if exists "tenant members can create subscriptions" on public.subscriptions;
create policy "tenant members can create subscriptions"
on public.subscriptions
for insert
to authenticated
with check (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = subscriptions.tenant_id
      and tenant_memberships.user_id = auth.uid()
  )
);

drop policy if exists "tenant members can update subscriptions" on public.subscriptions;
create policy "tenant members can update subscriptions"
on public.subscriptions
for update
to authenticated
using (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = subscriptions.tenant_id
      and tenant_memberships.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = subscriptions.tenant_id
      and tenant_memberships.user_id = auth.uid()
  )
);

drop policy if exists "tenant members can delete subscriptions" on public.subscriptions;
create policy "tenant members can delete subscriptions"
on public.subscriptions
for delete
to authenticated
using (
  exists (
    select 1
    from public.tenant_memberships
    where tenant_memberships.tenant_id = subscriptions.tenant_id
      and tenant_memberships.user_id = auth.uid()
  )
);
