-- Phase 5: Initial database schema and Row Level Security for Prompt Craft

create extension if not exists pgcrypto;

-- Shared trigger function to keep updated_at current on row updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles (one row per signed-in user; no email stored here)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_type text not null default 'student'
    check (user_type in ('student', 'professional')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users can insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 2. Templates (saved user prompt templates)
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  domain text not null
    check (domain in (
      'write-draft',
      'improve-edit',
      'learn-study',
      'summarize',
      'brainstorm-plan',
      'other'
    )),
  variant text not null
    check (variant in ('quick', 'detailed', 'askFirst')),
  title text not null
    check (char_length(trim(title)) between 1 and 120),
  body text not null
    check (char_length(trim(body)) between 1 and 8000),
  variables jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists templates_user_created_idx
  on public.templates (user_id, created_at desc);

drop trigger if exists set_templates_updated_at on public.templates;
create trigger set_templates_updated_at
  before update on public.templates
  for each row
  execute function public.set_updated_at();

alter table public.templates enable row level security;

create policy "Users can view their own templates"
  on public.templates
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own templates"
  on public.templates
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own templates"
  on public.templates
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own templates"
  on public.templates
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Feedback (server-only writes)
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  domain text not null
    check (domain in (
      'write-draft',
      'improve-edit',
      'learn-study',
      'summarize',
      'brainstorm-plan',
      'other'
    )),
  variant text not null
    check (variant in ('quick', 'detailed', 'askFirst')),
  rating text not null
    check (rating in ('up', 'down')),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;
revoke all on table public.feedback from anon, authenticated;

-- 4. Usage (daily counters, server-only writes)
create table if not exists public.usage (
  id uuid primary key default gen_random_uuid(),
  usage_key text not null
    check (char_length(trim(usage_key)) between 1 and 128),
  usage_date date not null default current_date,
  generate_count integer not null default 0 check (generate_count >= 0),
  test_count integer not null default 0 check (test_count >= 0),
  unique (usage_key, usage_date)
);

alter table public.usage enable row level security;
revoke all on table public.usage from anon, authenticated;

-- 5. Events (analytics without idea or prompt text, server-only writes)
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (char_length(trim(name)) between 1 and 80),
  domain text
    check (domain is null or domain in (
      'write-draft',
      'improve-edit',
      'learn-study',
      'summarize',
      'brainstorm-plan',
      'other'
    )),
  variant text
    check (variant is null or variant in ('quick', 'detailed', 'askFirst')),
  anonymous_session_id text
    check (anonymous_session_id is null or char_length(anonymous_session_id) <= 128),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.events enable row level security;
revoke all on table public.events from anon, authenticated;
