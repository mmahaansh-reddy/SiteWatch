-- Vendors belong to ONE project (deactivating or editing a vendor on one project must not touch others,
-- and a project's PM/Admin only sees their own project's vendors).
--
-- Existing vendors are given the project(s) that use them; a vendor used on several projects is copied
-- once per extra project and that project's records are re-pointed to its own copy.

alter table public.vendors add column project_id uuid references public.projects (id) on delete cascade;
drop index if exists public.vendors_name_key;   -- names are unique per project now (re-created below)

do $$
declare
  refs constant text[][] := array[
    ['project_members','vendor_id'], ['activities','vendor_id'], ['work_orders','vendor_id'], ['invoices','vendor_id'],
    ['payments','vendor_id'], ['diary_labour','vendor_id'], ['equipment','supplier_vendor_id'], ['change_orders','vendor_id'],
    ['documents','vendor_id'], ['dlp_terms','vendor_id'], ['warranty_items','vendor_id'], ['project_invites','vendor_id']];
  r text[];
  v record;
  projs uuid[];
  found uuid[];
  p uuid;
  i int;
  new_id uuid;
begin
  perform set_config('app.system', 'on', true);
  perform set_config('app.implementing', 'on', true);
  for v in select * from public.vendors loop
    projs := '{}';
    foreach r slice 1 in array refs loop
      execute format('select coalesce(array_agg(distinct project_id), ''{}'') from public.%I where %I = $1', r[1], r[2]) into found using v.id;
      projs := projs || found;
    end loop;
    select coalesce(array_agg(distinct x order by x), '{}') into projs from unnest(projs) x;
    if cardinality(projs) = 0 then
      -- unused: the projects where its creator is PM/Admin, else every project
      select coalesce(array_agg(project_id order by project_id), '{}') into projs
        from public.project_members where user_id = v.created_by and role in ('pm','admin');
      if cardinality(projs) = 0 then select coalesce(array_agg(id order by id), '{}') into projs from public.projects; end if;
    end if;
    if cardinality(projs) = 0 then continue; end if;

    update public.vendors set project_id = projs[1] where id = v.id;
    for i in 2 .. cardinality(projs) loop
      p := projs[i];
      new_id := gen_random_uuid();
      insert into public.vendors (id, project_id, name, trade, contact_name, phone, email, gstin, address, payment_terms, is_active, created_by, created_at)
        values (new_id, p, v.name, v.trade, v.contact_name, v.phone, v.email, v.gstin, v.address, v.payment_terms, v.is_active, v.created_by, v.created_at);
      foreach r slice 1 in array refs loop
        execute format('update public.%I set %I = $1 where %I = $2 and project_id = $3', r[1], r[2], r[2]) using new_id, v.id, p;
      end loop;
    end loop;
  end loop;
  perform set_config('app.system', 'off', true);
  perform set_config('app.implementing', 'off', true);
end $$;

delete from public.vendors where project_id is null;  -- only possible when there are no projects at all
alter table public.vendors alter column project_id set not null;
create unique index vendors_name_key on public.vendors (project_id, lower(name));
create index if not exists vendors_project_idx on public.vendors (project_id);

-- A record can only point at a vendor of its own project.
create or replace function app.check_vendor_project() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_vendor uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if v_vendor is not null and not exists (select 1 from public.vendors where id = v_vendor and project_id = new.project_id) then
    raise exception 'That vendor belongs to another project' using errcode = '23503';
  end if;
  return new;
end $$;

do $$
declare r text[];
begin
  foreach r slice 1 in array array[
    ['project_members','vendor_id'], ['activities','vendor_id'], ['work_orders','vendor_id'], ['invoices','vendor_id'],
    ['payments','vendor_id'], ['diary_labour','vendor_id'], ['equipment','supplier_vendor_id'], ['change_orders','vendor_id'],
    ['documents','vendor_id'], ['dlp_terms','vendor_id'], ['warranty_items','vendor_id'], ['project_invites','vendor_id']] loop
    execute format('drop trigger if exists check_vendor_project on public.%I', r[1]);
    execute format('create trigger check_vendor_project before insert or update of %I on public.%I for each row execute function app.check_vendor_project(%L)', r[2], r[1], r[2]);
  end loop;
end $$;

-- Access: the project's PM/Admin manage its vendors; others see the vendors they work with.
drop policy if exists vendors_manage on public.vendors;
drop policy if exists vendors_read_own on public.vendors;
create policy vendors_manage on public.vendors for all to authenticated
  using (app.is_platform_admin() or app.is_manager(project_id))
  with check (app.is_platform_admin() or app.is_manager(project_id));
create policy vendors_read_own on public.vendors for select to authenticated using (
  app.my_vendor(project_id) = id
  or exists (select 1 from public.activities a where a.project_id = vendors.project_id and a.engineer_id = (select auth.uid()) and a.vendor_id = vendors.id));
