-- Site Diary (FR-10.x) and Change Orders (FR-12.x) — completing the data flow.

-- FR-10.1: equipment on site is part of the diary entry.
alter table public.site_diary_entries add column if not exists equipment_on_site text;

-- Diary submission stamps the time; a submitted entry can't go back to draft.
create or replace function app.stamp_diary_submit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    new.submitted_at := now();
  end if;
  if tg_op = 'UPDATE' and old.status = 'submitted' and new.status = 'draft' then
    raise exception 'A submitted diary entry cannot be returned to draft' using errcode = '42501';
  end if;
  if new.entry_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Diary entries cannot be dated in the future' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger stamp_diary_submit before insert or update on public.site_diary_entries
  for each row execute function app.stamp_diary_submit();

-- Change orders: stamp submission; only drafts and submitted requests are editable;
-- "implemented" only via implement_change_order().
create or replace function app.guard_change_order() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    new.submitted_at := now();
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('approved', 'rejected', 'implemented')
       and (new.title, new.kind, new.reason, new.description, new.phase_id, new.activity_id, new.vendor_id,
            new.cost_impact_paise, new.schedule_impact_days)
           is distinct from
           (old.title, old.kind, old.reason, old.description, old.phase_id, old.activity_id, old.vendor_id,
            old.cost_impact_paise, old.schedule_impact_days) then
      raise exception 'A decided change order can''t be edited; raise a new one' using errcode = '42501';
    end if;
    if new.status = 'implemented' and old.status <> 'implemented'
       and coalesce(current_setting('app.implementing', true), '') <> 'on' then
      raise exception 'Use "Implement" to apply a change order' using errcode = '42501';
    end if;
    if old.status = 'implemented' and new.status <> 'implemented' then
      raise exception 'An implemented change order is final' using errcode = '42501';
    end if;
    if old.status in ('approved', 'rejected') and new.status in ('draft', 'submitted') then
      raise exception 'A decided change order can''t be reopened' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger guard_change_order before insert or update on public.change_orders
  for each row execute function app.guard_change_order();

-- Lines can only change while the change order is still a draft or submitted.
create or replace function app.guard_change_order_lines() returns trigger
language plpgsql set search_path = '' as $$
declare v_status public.co_status;
begin
  select status into v_status from public.change_orders
   where id = coalesce(new.change_order_id, old.change_order_id);
  if v_status in ('approved', 'rejected', 'implemented') then
    raise exception 'Lines of a decided change order can''t be changed' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_lines before insert or update or delete on public.change_order_boq_lines
  for each row execute function app.guard_change_order_lines();
create trigger guard_lines before insert or update or delete on public.change_order_schedule_lines
  for each row execute function app.guard_change_order_lines();

-- Next CO number for a project: CO-001, CO-002 …
create or replace function public.next_change_order_number(p_project uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select 'CO-' || lpad((coalesce(max(nullif(regexp_replace(number, '\D', '', 'g'), '')::int), 0) + 1)::text, 3, '0')
    from public.change_orders where project_id = p_project
$$;

-- FR-12.4: apply an APPROVED change order in one transaction.
--   * schedule lines shift the CURRENT plan (planned_start/end); baseline is untouched
--   * BOQ lines change CURRENT qty/rate of existing items, or add new items with a zero baseline
-- Runs with the caller's rights (RLS applies); only the PM may implement.
create or replace function public.implement_change_order(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  co   public.change_orders%rowtype;
  line record;
  n    int := 0;
begin
  select * into co from public.change_orders where id = p_id for update;
  if not found then
    raise exception 'Change order not found' using errcode = 'P0002';
  end if;
  if not app.has_role(co.project_id, 'pm') then
    raise exception 'Only the Founder''s Office / PM can implement change orders' using errcode = '42501';
  end if;
  if co.status <> 'approved' then
    raise exception 'Only an approved change order can be implemented (this one is %)', co.status using errcode = '22023';
  end if;

  for line in select * from public.change_order_schedule_lines where change_order_id = p_id loop
    update public.activities a
       set planned_start = a.planned_start + line.start_shift_days,
           planned_end   = greatest(a.planned_start + line.start_shift_days, a.planned_end + line.end_shift_days)
     where a.id = line.activity_id and a.project_id = co.project_id;
  end loop;

  for line in select * from public.change_order_boq_lines where change_order_id = p_id loop
    n := n + 1;
    if line.boq_item_id is not null then
      update public.boq_items b
         set current_qty = greatest(0, b.current_qty + line.qty_delta),
             current_rate_paise = case when line.rate_paise > 0 then line.rate_paise else b.current_rate_paise end
       where b.id = line.boq_item_id and b.project_id = co.project_id;
    else
      insert into public.boq_items (project_id, code, description, trade, phase_id, activity_id, unit,
                                    baseline_qty, baseline_rate_paise, current_qty, current_rate_paise, sort_order)
      select co.project_id, co.number || '-' || n, line.description,
             coalesce((select trade from public.activities where id = co.activity_id), 'general'),
             co.phase_id, co.activity_id, 'item', 0, 0, greatest(0, line.qty_delta), line.rate_paise,
             coalesce((select max(sort_order) + 1 from public.boq_items where project_id = co.project_id), 0);
    end if;
  end loop;

  perform set_config('app.implementing', 'on', true);
  update public.change_orders set status = 'implemented', implemented_at = now() where id = p_id;
  perform set_config('app.implementing', 'off', true);
end $$;

revoke all on function public.implement_change_order(uuid) from public, anon;
grant execute on function public.implement_change_order(uuid) to authenticated;
revoke all on function public.next_change_order_number(uuid) from public, anon;
grant execute on function public.next_change_order_number(uuid) to authenticated;
