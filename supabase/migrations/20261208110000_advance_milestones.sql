-- Advance payments (FR-14): a milestone may have NO trigger (no phase, no activity).
-- It is due as soon as it is created, so it can be approved and paid straight away.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.payment_milestones'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%trigger_phase_id IS NULL) <> (trigger_activity_id IS NULL%';
  if c is not null then execute format('alter table public.payment_milestones drop constraint %I', c); end if;
end $$;
alter table public.payment_milestones
  add constraint payment_milestones_one_trigger check (trigger_phase_id is null or trigger_activity_id is null);

-- No trigger = an advance: "done" from the start, so guard_milestone marks it due on insert.
create or replace function app.milestone_trigger_done(p_activity uuid, p_phase uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_activity is null and p_phase is null then true
    when p_activity is not null then exists (select 1 from public.activities a where a.id = p_activity and a.status = 'completed')
    else exists (select 1 from public.activities a where a.phase_id = p_phase)
         and not exists (select 1 from public.activities a where a.phase_id = p_phase and a.status <> 'completed')
  end
$$;
