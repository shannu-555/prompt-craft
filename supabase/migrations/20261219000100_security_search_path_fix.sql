-- Phase 9 security fix: lock search_path on existing trigger helper functions
-- Safe to re-run. Does not alter earlier migration files.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

create or replace function public.enforce_template_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  existing_count integer;
begin
  -- Serialize concurrent inserts for the same user so the 100-template cap cannot race.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(new.user_id::text)
  );

  select pg_catalog.count(*)
  into existing_count
  from public.templates t
  where t.user_id = new.user_id;

  if existing_count >= 100 then
    raise exception 'Template limit of 100 reached'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.enforce_template_limit() from public, anon, authenticated;
