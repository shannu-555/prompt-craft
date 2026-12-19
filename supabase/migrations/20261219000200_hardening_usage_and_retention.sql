-- Phase 9 security hardening:
-- 1. Add event_count, refund_count, and upstream_call_count columns to public.usage
-- 2. Extend atomic reserve_usage to support 'event' and 'upstream_call'
-- 3. Replace refund_usage with daily per-identity refund cap enforcement
-- 4. Add batched cleanup_old_telemetry() function (90-day retention)
-- Safe to re-run. Revokes EXECUTE from public, anon, and authenticated; service_role only.

alter table public.usage
  add column if not exists event_count integer not null default 0
  check (event_count >= 0);

alter table public.usage
  add column if not exists refund_count integer not null default 0
  check (refund_count >= 0);

alter table public.usage
  add column if not exists upstream_call_count integer not null default 0
  check (upstream_call_count >= 0);

create index if not exists usage_date_idx
  on public.usage (usage_date);

create index if not exists events_created_at_idx
  on public.events (created_at);

create index if not exists feedback_created_at_idx
  on public.feedback (created_at);

-- Extend reserve_usage to handle 'generate', 'test', 'feedback', 'event', and 'upstream_call'.
create or replace function public.reserve_usage(
  p_keys text[],
  p_limits integer[],
  p_scopes text[],
  p_kind text
)
returns table (
  allowed boolean,
  blocked_scope text,
  remaining integer
)
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.current_india_date();
  v_len integer := pg_catalog.array_length(p_keys, 1);
  v_idx integer;
  v_key text;
  v_limit integer;
  v_scope text;
  v_new_count integer;
  v_min_remaining integer := null;
  v_sorted_keys text[];
begin
  if p_kind not in ('generate', 'test', 'feedback', 'event', 'upstream_call') then
    raise exception 'Invalid usage kind';
  end if;

  if v_len is null
     or v_len = 0
     or pg_catalog.array_length(p_limits, 1) is distinct from v_len
     or pg_catalog.array_length(p_scopes, 1) is distinct from v_len then
    raise exception 'Mismatched usage arrays';
  end if;

  select pg_catalog.array_agg(k order by k)
  into v_sorted_keys
  from pg_catalog.unnest(p_keys) as k;

  for v_idx in 1..pg_catalog.array_length(v_sorted_keys, 1) loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_sorted_keys[v_idx])
    );
  end loop;

  begin
    for v_idx in 1..v_len loop
      v_key := p_keys[v_idx];
      v_limit := p_limits[v_idx];
      v_scope := p_scopes[v_idx];

      if v_limit <= 0 then
        raise exception '%', v_scope using errcode = 'P0429';
      end if;

      if p_kind = 'generate' then
        insert into public.usage (usage_key, usage_date, generate_count)
        values (v_key, v_today, 1)
        on conflict (usage_key, usage_date)
        do update set generate_count = public.usage.generate_count + 1
        where public.usage.generate_count < v_limit
        returning generate_count into v_new_count;
      elsif p_kind = 'test' then
        insert into public.usage (usage_key, usage_date, test_count)
        values (v_key, v_today, 1)
        on conflict (usage_key, usage_date)
        do update set test_count = public.usage.test_count + 1
        where public.usage.test_count < v_limit
        returning test_count into v_new_count;
      elsif p_kind = 'feedback' then
        insert into public.usage (usage_key, usage_date, feedback_count)
        values (v_key, v_today, 1)
        on conflict (usage_key, usage_date)
        do update set feedback_count = public.usage.feedback_count + 1
        where public.usage.feedback_count < v_limit
        returning feedback_count into v_new_count;
      elsif p_kind = 'event' then
        insert into public.usage (usage_key, usage_date, event_count)
        values (v_key, v_today, 1)
        on conflict (usage_key, usage_date)
        do update set event_count = public.usage.event_count + 1
        where public.usage.event_count < v_limit
        returning event_count into v_new_count;
      else
        insert into public.usage (usage_key, usage_date, upstream_call_count)
        values (v_key, v_today, 1)
        on conflict (usage_key, usage_date)
        do update set upstream_call_count = public.usage.upstream_call_count + 1
        where public.usage.upstream_call_count < v_limit
        returning upstream_call_count into v_new_count;
      end if;

      if not found then
        raise exception '%', v_scope using errcode = 'P0429';
      end if;

      if v_min_remaining is null or (v_limit - v_new_count) < v_min_remaining then
        v_min_remaining := v_limit - v_new_count;
      end if;
    end loop;

    return query select true, null::text, greatest(0, coalesce(v_min_remaining, 0));
  exception
    when sqlstate 'P0429' then
      return query select false, sqlerrm::text, 0;
  end;
end;
$$;

-- Drop old 2-argument refund_usage signature explicitly before replacing.
drop function if exists public.refund_usage(text[], text);
drop function if exists public.refund_usage(text[], text, text, integer);

-- Refunds 1 'generate' or 'test' unit only if the identity has not reached p_refund_limit today.
-- Never touches upstream_call_count. Returns true when refunded, false if refund cap hit.
create or replace function public.refund_usage(
  p_keys text[],
  p_kind text,
  p_identity_key text,
  p_refund_limit integer default 10
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.current_india_date();
  v_len integer := pg_catalog.array_length(p_keys, 1);
  v_new_refunds integer;
begin
  if p_kind not in ('generate', 'test') then
    return false;
  end if;

  if v_len is null or v_len = 0 or p_identity_key is null or p_refund_limit <= 0 then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_identity_key)
  );

  insert into public.usage (usage_key, usage_date, refund_count)
  values (p_identity_key, v_today, 1)
  on conflict (usage_key, usage_date)
  do update set refund_count = public.usage.refund_count + 1
  where public.usage.refund_count < p_refund_limit
  returning refund_count into v_new_refunds;

  if not found then
    return false;
  end if;

  if p_kind = 'generate' then
    update public.usage
    set generate_count = greatest(0, public.usage.generate_count - 1)
    where public.usage.usage_key = any(p_keys)
      and public.usage.usage_date = v_today;
  else
    update public.usage
    set test_count = greatest(0, public.usage.test_count - 1)
    where public.usage.usage_key = any(p_keys)
      and public.usage.usage_date = v_today;
  end if;

  return true;
end;
$$;

-- Deletes telemetry rows older than p_retention_days in small batches to avoid long locks.
-- Uses usage_date for public.usage and created_at for public.events and public.feedback.
create or replace function public.cleanup_old_telemetry(
  p_retention_days integer default 90,
  p_batch_size integer default 1000
)
returns table (
  usage_deleted bigint,
  events_deleted bigint,
  feedback_deleted bigint
)
language plpgsql
set search_path = ''
as $$
declare
  v_days integer := greatest(1, coalesce(p_retention_days, 90));
  v_batch integer := least(5000, greatest(1, coalesce(p_batch_size, 1000)));
  v_cutoff_date date := public.current_india_date() - v_days;
  v_cutoff_ts timestamptz := pg_catalog.now() - pg_catalog.make_interval(days => v_days);
  v_step bigint;
  v_usage_total bigint := 0;
  v_events_total bigint := 0;
  v_feedback_total bigint := 0;
begin
  loop
    delete from public.usage u
    where u.id in (
      select u2.id
      from public.usage u2
      where u2.usage_date < v_cutoff_date
      limit v_batch
    );
    get diagnostics v_step = row_count;
    v_usage_total := v_usage_total + v_step;
    exit when v_step < v_batch;
  end loop;

  loop
    delete from public.events e
    where e.id in (
      select e2.id
      from public.events e2
      where e2.created_at < v_cutoff_ts
      limit v_batch
    );
    get diagnostics v_step = row_count;
    v_events_total := v_events_total + v_step;
    exit when v_step < v_batch;
  end loop;

  loop
    delete from public.feedback f
    where f.id in (
      select f2.id
      from public.feedback f2
      where f2.created_at < v_cutoff_ts
      limit v_batch
    );
    get diagnostics v_step = row_count;
    v_feedback_total := v_feedback_total + v_step;
    exit when v_step < v_batch;
  end loop;

  return query select v_usage_total, v_events_total, v_feedback_total;
end;
$$;

revoke all on function public.reserve_usage(text[], integer[], text[], text) from public, anon, authenticated;
revoke all on function public.refund_usage(text[], text, text, integer) from public, anon, authenticated;
revoke all on function public.cleanup_old_telemetry(integer, integer) from public, anon, authenticated;

grant execute on function public.reserve_usage(text[], integer[], text[], text) to service_role;
grant execute on function public.refund_usage(text[], text, text, integer) to service_role;
grant execute on function public.cleanup_old_telemetry(integer, integer) to service_role;
