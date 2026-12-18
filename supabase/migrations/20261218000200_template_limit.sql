-- Phase 6: Enforce 100-template per-user cap in the database

create or replace function public.enforce_template_limit()
returns trigger
language plpgsql
as $$
declare
  existing_count integer;
begin
  -- Serialize concurrent inserts for the same user so the 100-template cap cannot race.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  select count(*)
  into existing_count
  from public.templates
  where user_id = new.user_id;

  if existing_count >= 100 then
    raise exception 'Template limit of 100 reached'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists check_templates_user_limit on public.templates;
create trigger check_templates_user_limit
  before insert on public.templates
  for each row
  execute function public.enforce_template_limit();
