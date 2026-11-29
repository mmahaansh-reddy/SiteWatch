-- Budget & BOQ (FR-2.x, FR-4.3) and the phase-linked Payment Schedule (FR-14.x).

-- System-made status changes (payment recorded → invoice/milestone becomes paid) bypass the
-- PM-only status guard; people still can't set those statuses by hand.
create or replace function app.guard_approval() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_states text[] := tg_argv::text[];
begin
  if auth.role() = 'service_role' then return new; end if;
  if coalesce(current_setting('app.system', true), '') = 'on' then return new; end if;
  if (tg_op = 'INSERT' or new.status is distinct from old.status)
     and new.status::text = any (v_states)
     and not app.has_role(new.project_id, 'pm') then
    raise exception 'Only the Founder''s Office / PM can set status "%"', new.status using errcode = '42501';
  end if;
  return new;
end $$;

-- "paid" / "partially_paid" only ever come from recorded payments.
drop trigger if exists guard_approval on public.invoices;
create trigger guard_approval before insert or update on public.invoices
  for each row execute function app.guard_approval('approved', 'rejected', 'partially_paid', 'paid');

-- ---------------------------------------------------------------------------
-- Invoices: decided invoices are frozen; manual "paid" is not allowed.
-- ---------------------------------------------------------------------------
create or replace function app.guard_invoice() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.system', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'submitted'
       and (new.vendor_id, new.work_order_id, new.boq_item_id, new.invoice_number, new.invoice_date,
            new.amount_paise, new.tax_paise)
           is distinct from
           (old.vendor_id, old.work_order_id, old.boq_item_id, old.invoice_number, old.invoice_date,
            old.amount_paise, old.tax_paise) then
      raise exception 'A decided invoice can''t be edited' using errcode = '42501';
    end if;
    if new.status in ('partially_paid', 'paid') and new.status is distinct from old.status then
      raise exception 'Record a payment to mark an invoice paid' using errcode = '42501';
    end if;
    if old.status in ('approved', 'partially_paid', 'paid', 'rejected') and new.status = 'submitted' then
      raise exception 'A decided invoice can''t be reopened' using errcode = '42501';
    end if;
    if old.status = 'rejected' and new.status <> 'rejected' then
      raise exception 'A rejected invoice is final; record a new one' using errcode = '42501';
    end if;
  elsif new.status <> 'submitted' and not app.has_role(new.project_id, 'pm') then
    raise exception 'New invoices start as submitted' using errcode = '42501';
  end if;
  if new.invoice_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Invoice date can''t be in the future' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger guard_invoice before insert or update on public.invoices
  for each row execute function app.guard_invoice();

-- FR-2.5 / FR-7.1: notify PMs when approved spend on a BOQ line crosses the project threshold.
create or replace function app.budget_threshold_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pct numeric;
  v_threshold numeric;
  v_item record;
begin
  if new.boq_item_id is null or new.status not in ('approved', 'partially_paid', 'paid')
     or (tg_op = 'UPDATE' and old.status in ('approved', 'partially_paid', 'paid')) then
    return null;
  end if;
  select b.code, b.description, b.current_amount_paise into v_item from public.boq_items b where b.id = new.boq_item_id;
  select p.budget_alert_pct into v_threshold from public.projects p where p.id = new.project_id;
  select 100.0 * coalesce(sum(i.amount_paise), 0) / nullif(v_item.current_amount_paise, 0) into v_pct
    from public.invoices i
   where i.boq_item_id = new.boq_item_id and i.status in ('approved', 'partially_paid', 'paid');
  if v_pct is not null and v_pct >= v_threshold then
    insert into public.notifications (user_id, project_id, kind, title, body, entity_type, entity_id, dedupe_key)
    select pm.user_id, new.project_id, 'budget_threshold',
           'Budget ' || round(v_pct) || '% used: ' || v_item.code,
           v_item.description || ' has reached ' || round(v_pct, 1) || '% of its budget.',
           'boq_item', new.boq_item_id,
           'budget-' || new.boq_item_id || '-' || (case when v_pct >= 100 then 'over' else 'near' end)
      from public.project_members pm
     where pm.project_id = new.project_id and pm.role = 'pm'
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end $$;
create trigger budget_threshold_alert after insert or update on public.invoices
  for each row execute function app.budget_threshold_alert();

-- ---------------------------------------------------------------------------
-- Payment milestones
-- ---------------------------------------------------------------------------
-- Is the milestone's trigger (activity, or every activity of the phase) complete?
create or replace function app.milestone_trigger_done(p_activity uuid, p_phase uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_activity is not null then exists (select 1 from public.activities a where a.id = p_activity and a.status = 'completed')
    else exists (select 1 from public.activities a where a.phase_id = p_phase)
         and not exists (select 1 from public.activities a where a.phase_id = p_phase and a.status <> 'completed')
  end
$$;

create or replace function app.guard_milestone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.system', true), '') = 'on' then return new; end if;

  -- FR-14.2: a milestone whose trigger is already complete is due straight away.
  if new.status = 'not_due'
     and (tg_op = 'INSERT' or new.trigger_activity_id is distinct from old.trigger_activity_id
          or new.trigger_phase_id is distinct from old.trigger_phase_id)
     and app.milestone_trigger_done(new.trigger_activity_id, new.trigger_phase_id) then
    new.status := 'due';
    new.due_at := now();
    new.triggered_progress := 100;
  end if;

  if tg_op = 'UPDATE' then
    if old.status in ('approved', 'paid')
       and (new.amount_paise, new.pct_of_contract, new.trigger_activity_id, new.trigger_phase_id, new.work_order_id)
           is distinct from
           (old.amount_paise, old.pct_of_contract, old.trigger_activity_id, old.trigger_phase_id, old.work_order_id) then
      raise exception 'An approved milestone can''t be changed' using errcode = '42501';
    end if;
    if new.status = 'paid' and old.status <> 'paid' then
      raise exception 'Record a payment to mark a milestone paid' using errcode = '42501';
    end if;
    if old.status = 'paid' and new.status <> 'paid' then
      raise exception 'A paid milestone is final' using errcode = '42501';
    end if;
    -- FR-14.5: approving before the trigger is complete needs a reason on record.
    if new.status = 'approved' and old.status = 'not_due' and coalesce(trim(new.off_trigger_reason), '') = '' then
      raise exception 'Give a reason for approving this milestone ahead of its trigger' using errcode = '22023';
    end if;
    if new.status = 'approved' and old.status <> 'approved' then
      new.approved_by := auth.uid();
      new.approved_at := now();
    end if;
    if new.status in ('not_due', 'due') and old.status = 'approved' then
      new.approved_by := null;
      new.approved_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger guard_milestone before insert or update on public.payment_milestones
  for each row execute function app.guard_milestone();

-- ---------------------------------------------------------------------------
-- Payments: validate, then roll status forward on the invoice / milestone.
-- ---------------------------------------------------------------------------
create or replace function app.check_payment() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_inv record;
  v_ms  record;
  v_paid bigint;
begin
  if new.paid_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Payment date can''t be in the future' using errcode = '22023';
  end if;
  if new.invoice_id is not null and new.milestone_id is not null then
    raise exception 'A payment settles either an invoice or a milestone, not both' using errcode = '22023';
  end if;
  if new.invoice_id is not null then
    select * into v_inv from public.invoices where id = new.invoice_id;
    if v_inv.status not in ('approved', 'partially_paid') then
      raise exception 'Only approved invoices can be paid (this one is %)', v_inv.status using errcode = '22023';
    end if;
    if v_inv.vendor_id <> new.vendor_id then
      raise exception 'Payment vendor doesn''t match the invoice' using errcode = '22023';
    end if;
    select coalesce(sum(amount_paise), 0) into v_paid from public.payments where invoice_id = new.invoice_id;
    if v_paid + new.amount_paise > v_inv.amount_paise + v_inv.tax_paise then
      raise exception 'Payment is more than the amount still due on this invoice' using errcode = '22023';
    end if;
  end if;
  if new.milestone_id is not null then
    select m.*, w.vendor_id into v_ms from public.payment_milestones m
      join public.work_orders w on w.id = m.work_order_id where m.id = new.milestone_id;
    if v_ms.status <> 'approved' then
      raise exception 'Approve the milestone before paying it (it is %)', replace(v_ms.status::text, '_', ' ') using errcode = '22023';
    end if;
    if v_ms.vendor_id <> new.vendor_id then
      raise exception 'Payment vendor doesn''t match the milestone''s contract' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger check_payment before insert on public.payments
  for each row execute function app.check_payment();

create or replace function app.apply_payment() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_inv_id uuid := coalesce(new.invoice_id, old.invoice_id);
  v_ms_id  uuid := coalesce(new.milestone_id, old.milestone_id);
  v_total  bigint;
  v_paid   bigint;
begin
  perform set_config('app.system', 'on', true);
  if v_inv_id is not null then
    select amount_paise + tax_paise into v_total from public.invoices where id = v_inv_id;
    select coalesce(sum(amount_paise), 0) into v_paid from public.payments where invoice_id = v_inv_id;
    update public.invoices
       set status = case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partially_paid' else 'approved' end::public.invoice_status
     where id = v_inv_id and status in ('approved', 'partially_paid', 'paid');
  end if;
  if v_ms_id is not null then
    select coalesce(sum(amount_paise), 0) into v_paid from public.payments where milestone_id = v_ms_id;
    update public.payment_milestones
       set status = case when v_paid > 0 then 'paid' else 'approved' end::public.milestone_status,
           paid_on = (select max(paid_on) from public.payments where milestone_id = v_ms_id)
     where id = v_ms_id;
  end if;
  perform set_config('app.system', 'off', true);
  return null;
end $$;
create trigger apply_payment after insert or delete on public.payments
  for each row execute function app.apply_payment();

-- Contractors see BOQ lines for their trade's activities AND lines their invoices were billed to.
drop policy if exists boq_read_con on public.boq_items;
create policy boq_read_con on public.boq_items for select to authenticated using (
  app.has_role(project_id, 'contractor') and (
    exists (select 1 from public.activities a where a.id = boq_items.activity_id and a.vendor_id = app.my_vendor(project_id))
    or exists (select 1 from public.invoices i where i.boq_item_id = boq_items.id and i.vendor_id = app.my_vendor(project_id))));

-- Site engineers see work orders (to bill against) — read only.
create policy work_orders_read_se on public.work_orders for select to authenticated using (app.has_role(project_id, 'site_engineer'));
