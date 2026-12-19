-- Manual verification script for Phase 7 atomic usage functions.
-- Run this in the Supabase SQL Editor after applying 20261218000300_usage_functions.sql.
-- Runs all checks without stopping on the first failure, prints one row per check + summary,
-- and deletes ONLY rows where left(usage_key, 7) = '__test_'.

drop table if exists pg_temp._usage_test_results;
create temp table _usage_test_results (
  seq integer generated always as identity,
  check_name text not null,
  status text not null,
  details text not null
);

do $$
declare
  v_allowed boolean;
  v_scope text;
  v_remaining integer;
  v_row_count bigint;
  v_gen_user integer;
  v_gen_global integer;
  v_today date := public.current_india_date();
  v_passed integer;
  v_failed integer;
  v_refunded boolean;
  v_old_usage_deleted bigint;
  v_old_events_deleted bigint;
  v_old_feedback_deleted bigint;
  v_fresh_usage_left integer;
  v_test_fb_old_id uuid;
  v_test_fb_fresh_id uuid;
begin
  -- Clean any leftover test rows before starting
  delete from public.usage where left(usage_key, 7) = '__test_';
  delete from public.events where left(coalesce(anonymous_session_id, ''), 7) = '__test_';

  -- Check 1: First reserve succeeds (limit 2 -> remaining 1)
  begin
    select r.allowed, r.blocked_scope, r.remaining
    into v_allowed, v_scope, v_remaining
    from public.reserve_usage(
      array['__test_user__', '__test_ip__', '__test_global__'],
      array[2, 5, 10],
      array['user', 'ip', 'global'],
      'generate'
    ) as r;

    insert into _usage_test_results (check_name, status, details)
    values (
      '1. First reserve succeeds',
      case when v_allowed is true and v_scope is null and v_remaining = 1 then 'PASS' else 'FAIL' end,
      format('actual=(allowed=%s, scope=%s, remaining=%s) expected=(allowed=t, scope=<NULL>, remaining=1)', v_allowed, coalesce(v_scope, '<NULL>'), v_remaining)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('1. First reserve succeeds', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 2: Second reserve succeeds (limit 2 -> remaining 0)
  begin
    select r.allowed, r.blocked_scope, r.remaining
    into v_allowed, v_scope, v_remaining
    from public.reserve_usage(
      array['__test_user__', '__test_ip__', '__test_global__'],
      array[2, 5, 10],
      array['user', 'ip', 'global'],
      'generate'
    ) as r;

    insert into _usage_test_results (check_name, status, details)
    values (
      '2. Second reserve hits cap cleanly',
      case when v_allowed is true and v_scope is null and v_remaining = 0 then 'PASS' else 'FAIL' end,
      format('actual=(allowed=%s, scope=%s, remaining=%s) expected=(allowed=t, scope=<NULL>, remaining=0)', v_allowed, coalesce(v_scope, '<NULL>'), v_remaining)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('2. Second reserve hits cap cleanly', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 3: Third reserve blocked at user limit
  begin
    select r.allowed, r.blocked_scope, r.remaining
    into v_allowed, v_scope, v_remaining
    from public.reserve_usage(
      array['__test_user__', '__test_ip__', '__test_global__'],
      array[2, 5, 10],
      array['user', 'ip', 'global'],
      'generate'
    ) as r;

    insert into _usage_test_results (check_name, status, details)
    values (
      '3. Third reserve blocked by user limit',
      case when v_allowed is false and v_scope = 'user' and v_remaining = 0 then 'PASS' else 'FAIL' end,
      format('actual=(allowed=%s, scope=%s, remaining=%s) expected=(allowed=f, scope=user, remaining=0)', v_allowed, coalesce(v_scope, '<NULL>'), v_remaining)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('3. Third reserve blocked by user limit', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 4: Global limit failure rolls back user & ip increments (all-or-nothing)
  begin
    select r.allowed, r.blocked_scope, r.remaining
    into v_allowed, v_scope, v_remaining
    from public.reserve_usage(
      array['__test_user2__', '__test_ip2__', '__test_global__'],
      array[5, 5, 2],
      array['user', 'ip', 'global'],
      'generate'
    ) as r;

    select count(*) into v_row_count
    from public.usage
    where usage_key in ('__test_user2__', '__test_ip2__')
      and usage_date = v_today;

    insert into _usage_test_results (check_name, status, details)
    values (
      '4. Failed reserve leaves other counters unchanged',
      case when v_allowed is false and v_scope = 'global' and v_row_count = 0 then 'PASS' else 'FAIL' end,
      format('actual=(allowed=%s, scope=%s, leaked_rows=%s) expected=(allowed=f, scope=global, leaked_rows=0)', v_allowed, coalesce(v_scope, '<NULL>'), v_row_count)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('4. Failed reserve leaves other counters unchanged', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 5: get_usage_counts returns expected counts before refund
  begin
    select coalesce(max(c.generate_count), -1)
    into v_gen_user
    from public.get_usage_counts(array['__test_user__']) as c;

    insert into _usage_test_results (check_name, status, details)
    values (
      '5. get_usage_counts matches reserved count',
      case when v_gen_user = 2 then 'PASS' else 'FAIL' end,
      format('actual=(generate_count=%s) expected=(generate_count=2)', v_gen_user)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('5. get_usage_counts matches reserved count', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 6: Refund 3 times on count=2 stops at 0 and never goes negative
  begin
    v_refunded := public.refund_usage(array['__test_user__', '__test_ip__', '__test_global__'], 'generate', '__test_user__', 10);
    v_refunded := public.refund_usage(array['__test_user__', '__test_ip__', '__test_global__'], 'generate', '__test_user__', 10);
    v_refunded := public.refund_usage(array['__test_user__', '__test_ip__', '__test_global__'], 'generate', '__test_user__', 10);

    select coalesce(max(generate_count), -1)
    into v_gen_user
    from public.usage
    where usage_key = '__test_user__' and usage_date = v_today;

    select coalesce(max(generate_count), -1)
    into v_gen_global
    from public.usage
    where usage_key = '__test_global__' and usage_date = v_today;

    insert into _usage_test_results (check_name, status, details)
    values (
      '6. Refund never goes below zero',
      case when v_gen_user = 0 and v_gen_global = 0 then 'PASS' else 'FAIL' end,
      format('actual=(user_count=%s, global_count=%s) expected=(user_count=0, global_count=0)', v_gen_user, v_gen_global)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('6. Refund never goes below zero', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 7: Refund respects daily per-identity refund limit
  begin
    delete from public.usage where usage_key = '__test_refund_user__';
    perform public.reserve_usage(array['__test_refund_user__'], array[10], array['user'], 'generate');
    perform public.reserve_usage(array['__test_refund_user__'], array[10], array['user'], 'generate');
    v_refunded := public.refund_usage(array['__test_refund_user__'], 'generate', '__test_refund_user__', 1);
    v_allowed := public.refund_usage(array['__test_refund_user__'], 'generate', '__test_refund_user__', 1);

    select coalesce(max(generate_count), -1)
    into v_gen_user
    from public.usage
    where usage_key = '__test_refund_user__' and usage_date = v_today;

    insert into _usage_test_results (check_name, status, details)
    values (
      '7. Refund daily cap blocks second refund',
      case when v_refunded is true and v_allowed is false and v_gen_user = 1 then 'PASS' else 'FAIL' end,
      format('actual=(first=%s, second=%s, count=%s) expected=(first=t, second=f, count=1)', v_refunded, v_allowed, v_gen_user)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('7. Refund daily cap blocks second refund', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 8: Event and upstream_call counters increment and block atomically
  begin
    select r.allowed, r.remaining into v_allowed, v_remaining
    from public.reserve_usage(array['__test_evt__'], array[1], array['user'], 'event') as r;
    select r.allowed, r.blocked_scope into v_refunded, v_scope
    from public.reserve_usage(array['__test_evt__'], array[1], array['user'], 'event') as r;

    select r.allowed, r.remaining into v_allowed, v_remaining
    from public.reserve_usage(array['__test_up__'], array[1], array['global'], 'upstream_call') as r;

    insert into _usage_test_results (check_name, status, details)
    values (
      '8. Event and upstream_call counters enforce caps',
      case when v_refunded is false and v_scope = 'user' and v_allowed is true and v_remaining = 0 then 'PASS' else 'FAIL' end,
      format('actual=(evt2_allowed=%s, evt2_scope=%s, up1_allowed=%s, up1_rem=%s)', v_refunded, coalesce(v_scope, '<NULL>'), v_allowed, v_remaining)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('8. Event and upstream_call counters enforce caps', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Check 9: cleanup_old_telemetry deletes >90d test rows and keeps fresh test rows
  begin
    insert into public.usage (usage_key, usage_date, generate_count)
    values ('__test_old_usage__', v_today - 95, 1), ('__test_fresh_usage__', v_today, 1);

    insert into public.events (name, domain, variant, anonymous_session_id, created_at)
    values ('copy', 'other', 'quick', '__test_old_evt__', now() - interval '95 days');

    insert into public.feedback (domain, variant, rating, created_at)
    values ('other', 'quick', 'up', now() - interval '95 days')
    returning id into v_test_fb_old_id;

    insert into public.feedback (domain, variant, rating, created_at)
    values ('other', 'quick', 'up', now())
    returning id into v_test_fb_fresh_id;

    select c.usage_deleted, c.events_deleted, c.feedback_deleted
    into v_old_usage_deleted, v_old_events_deleted, v_old_feedback_deleted
    from public.cleanup_old_telemetry(90, 50) as c;

    select count(*)::integer into v_fresh_usage_left
    from public.usage
    where usage_key = '__test_fresh_usage__';

    insert into _usage_test_results (check_name, status, details)
    values (
      '9. cleanup_old_telemetry removes 90d+ rows and keeps fresh rows',
      case
        when v_old_usage_deleted >= 1
         and v_old_events_deleted >= 1
         and v_old_feedback_deleted >= 1
         and v_fresh_usage_left = 1
         and not exists (select 1 from public.feedback where id = v_test_fb_old_id)
         and exists (select 1 from public.feedback where id = v_test_fb_fresh_id)
        then 'PASS' else 'FAIL'
      end,
      format('actual=(usage_del=%s, evt_del=%s, fb_del=%s, fresh_kept=%s)', v_old_usage_deleted, v_old_events_deleted, v_old_feedback_deleted, v_fresh_usage_left)
    );
  exception when others then
    insert into _usage_test_results (check_name, status, details)
    values ('9. cleanup_old_telemetry removes 90d+ rows and keeps fresh rows', 'FAIL', format('error %s: %s', sqlstate, sqlerrm));
  end;

  -- Always clean up test rows after checks
  delete from public.usage where left(usage_key, 7) = '__test_';
  delete from public.events where left(coalesce(anonymous_session_id, ''), 7) = '__test_';
  if v_test_fb_old_id is not null then
    delete from public.feedback where id = v_test_fb_old_id;
  end if;
  if v_test_fb_fresh_id is not null then
    delete from public.feedback where id = v_test_fb_fresh_id;
  end if;

  -- Append summary row
  select
    count(*) filter (where status = 'PASS')::integer,
    count(*) filter (where status = 'FAIL')::integer
  into v_passed, v_failed
  from _usage_test_results;

  insert into _usage_test_results (check_name, status, details)
  values (
    'SUMMARY',
    case when v_failed = 0 then 'PASS' else 'FAIL' end,
    format('%s passed, %s failed (cleaned rows with left(usage_key, 7) = ''__test_'')', v_passed, v_failed)
  );
end;
$$;

select check_name, status, details
from _usage_test_results
order by seq;
