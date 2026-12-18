-- Phase 7: Atomic usage reservation, refund, and feedback session counters
-- This version fixes the invalid pg_catalog.greatest() calls and is safe to re-run.

alter table public.usage
  add column if not exists feedback_count integer not null default 0
  check (feedback_count >= 0);

create or replace function public.current_india_date()
returns date
language sql
stable
set search_path = ''
as $$
  select pg_catalog.timezone('Asia/Kolkata', pg_catalog.now())::date;
$$;

-- Atomically reserves 1 unit across all provided scopes (all-or-nothing).
-- If any scope hits its limit, raises P0429 internally so every increment rolls back,
-- and returns allowed = false with the blocked scope name ('user', 'ip', or 'global').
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
  if p_kind not in ('generate', 'test', 'feedback') then
    raise exception 'Invalid usage kind';
  end if;

  if v_len is null
     or v_len = 0
     or pg_catalog.array_length(p_limits, 1) is distinct from v_len
     or pg_catalog.array_length(p_scopes, 1) is distinct from v_len then
    raise exception 'Mismatched usage arrays';
  end if;

  -- Lock keys in sorted order to prevent deadlocks under concurrent clicks.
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
        insert into public.usage (usage_key, usage_date, generate_count, test_count, feedback_count)
        values (v_key, v_today, 1, 0, 0)
        on conflict (usage_key, usage_date)
        do update set generate_count = public.usage.generate_count + 1
        where public.usage.generate_count < v_limit
        returning generate_count into v_new_count;
      elsif p_kind = 'test' then
        insert into public.usage (usage_key, usage_date, generate_count, test_count, feedback_count)
        values (v_key, v_today, 0, 1, 0)
        on conflict (usage_key, usage_date)
        do update set test_count = public.usage.test_count + 1
        where public.usage.test_count < v_limit
        returning test_count into v_new_count;
      else
        insert into public.usage (usage_key, usage_date, generate_count, test_count, feedback_count)
        values (v_key, v_today, 0, 0, 1)
        on conflict (usage_key, usage_date)
        do update set feedback_count = public.usage.feedback_count + 1
        where public.usage.feedback_count < v_limit
        returning feedback_count into v_new_count;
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

-- Refunds 1 unit across the provided keys for today (Asia/Kolkata), never going below 0.
create or replace function public.refund_usage(
  p_keys text[],
  p_kind text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.current_india_date();
  v_len integer := pg_catalog.array_length(p_keys, 1);
begin
  if v_len is null or v_len = 0 then
    return;
  end if;

  if p_kind = 'generate' then
    update public.usage
    set generate_count = greatest(0, public.usage.generate_count - 1)
    where public.usage.usage_key = any(p_keys)
      and public.usage.usage_date = v_today;
  elsif p_kind = 'test' then
    update public.usage
    set test_count = greatest(0, public.usage.test_count - 1)
    where public.usage.usage_key = any(p_keys)
      and public.usage.usage_date = v_today;
  end if;
end;
$$;

-- Reads today's usage counts (Asia/Kolkata) for the given keys.
create or replace function public.get_usage_counts(
  p_keys text[]
)
returns table (
  usage_key text,
  generate_count integer,
  test_count integer
)
language sql
stable
set search_path = ''
as $$
  select
    u.usage_key,
    u.generate_count,
    u.test_count
  from public.usage u
  where u.usage_key = any(p_keys)
    and u.usage_date = public.current_india_date();
$$;

revoke all on function public.current_india_date() from public, anon, authenticated;
revoke all on function public.reserve_usage(text[], integer[], text[], text) from public, anon, authenticated;
revoke all on function public.refund_usage(text[], text) from public, anon, authenticated;
revoke all on function public.get_usage_counts(text[]) from public, anon, authenticated;

grant execute on function public.current_india_date() to service_role;
grant execute on function public.reserve_usage(text[], integer[], text[], text) to service_role;
grant execute on function public.refund_usage(text[], text) to service_role;
grant execute on function public.get_usage_counts(text[]) to service_role;
