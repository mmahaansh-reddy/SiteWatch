-- Progress fixes:
--  * lowering progress below 100 % on a finished activity (actual end unchanged) reopens it — the old
--    actual end is cleared, so "actual end ⇒ 100 %" no longer silently undoes the change;
--  * reopening with no progress and no actual start goes back to "not started";
--  * actual dates can't be in the future (IST).
create or replace function app.normalize_activity() returns trigger
language plpgsql set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if tg_op = 'INSERT' then
    new.baseline_start := coalesce(new.baseline_start, new.planned_start);
    new.baseline_end   := coalesce(new.baseline_end, new.planned_end);
  end if;
  if tg_op = 'UPDATE' and new.progress < 100 and new.progress is distinct from old.progress
     and new.actual_end is not distinct from old.actual_end then
    new.actual_end := null;
  end if;
  if new.actual_start is distinct from (case when tg_op = 'UPDATE' then old.actual_start end) and new.actual_start > v_today then
    raise exception 'Actual start can''t be in the future' using errcode = '22023';
  end if;
  if new.actual_end is distinct from (case when tg_op = 'UPDATE' then old.actual_end end) and new.actual_end > v_today then
    raise exception 'Actual end can''t be in the future' using errcode = '22023';
  end if;
  if new.actual_end is not null then new.progress := 100; end if;
  if new.progress = 100 then
    new.actual_start := coalesce(new.actual_start, v_today);
    new.actual_end   := coalesce(new.actual_end, greatest(v_today, new.actual_start));
    new.status       := 'completed';
  elsif new.status = 'completed' then
    new.status := case when new.progress > 0 or new.actual_start is not null then 'in_progress' else 'not_started' end;
  end if;
  if new.progress > 0 and new.actual_start is null then new.actual_start := v_today; end if;
  if new.status = 'not_started' and new.actual_start is not null then new.status := 'in_progress'; end if;
  return new;
end $$;
