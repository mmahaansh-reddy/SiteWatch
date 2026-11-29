-- FR-2.5 refinement: a finished BOQ line billed within budget is closed out, not an alert.
-- Over budget always alerts; the threshold alerts while work is still running.
create or replace function app.budget_threshold_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pct numeric;
  v_threshold numeric;
  v_item record;
  v_spent bigint;
begin
  if new.boq_item_id is null or new.status not in ('approved', 'partially_paid', 'paid')
     or (tg_op = 'UPDATE' and old.status in ('approved', 'partially_paid', 'paid')) then
    return null;
  end if;
  select b.code, b.description, b.current_amount_paise, b.actual_qty, b.current_qty into v_item
    from public.boq_items b where b.id = new.boq_item_id;
  select p.budget_alert_pct into v_threshold from public.projects p where p.id = new.project_id;
  select coalesce(sum(i.amount_paise), 0) into v_spent
    from public.invoices i
   where i.boq_item_id = new.boq_item_id and i.status in ('approved', 'partially_paid', 'paid');
  v_pct := 100.0 * v_spent / nullif(v_item.current_amount_paise, 0);
  if v_pct is null then return null; end if;
  if v_spent > v_item.current_amount_paise
     or (v_pct >= v_threshold and not (v_item.current_qty > 0 and v_item.actual_qty >= v_item.current_qty)) then
    insert into public.notifications (user_id, project_id, kind, title, body, entity_type, entity_id, dedupe_key)
    select pm.user_id, new.project_id, 'budget_threshold',
           case when v_spent > v_item.current_amount_paise then 'Over budget: ' else 'Budget ' || round(v_pct) || '% used: ' end || v_item.code,
           v_item.description || ' has reached ' || round(v_pct, 1) || '% of its budget.',
           'boq_item', new.boq_item_id,
           'budget-' || new.boq_item_id || '-' || (case when v_spent > v_item.current_amount_paise then 'over' else 'near' end)
      from public.project_members pm
     where pm.project_id = new.project_id and pm.role = 'pm'
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end $$;
