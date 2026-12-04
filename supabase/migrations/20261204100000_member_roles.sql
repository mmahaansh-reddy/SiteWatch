-- Editing people's roles (FR-8.2): keep every project manageable, and push role changes live.

-- A project must always keep at least one Founder's Office / PM (the only approver).
create or replace function app.keep_one_pm() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'pm'
     and (tg_op = 'DELETE' or new.role <> 'pm')
     and exists (select 1 from public.projects p where p.id = old.project_id)   -- not a project deletion
     and not exists (select 1 from public.project_members m
                      where m.project_id = old.project_id and m.role = 'pm' and m.user_id <> old.user_id) then
    raise exception 'A project needs at least one Founder''s Office / PM — make someone else PM first' using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
create trigger keep_one_pm before update or delete on public.project_members
  for each row execute function app.keep_one_pm();

-- Contractors act for one vendor; nobody else carries a vendor.
create or replace function app.normalize_member() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.role <> 'contractor' then new.vendor_id := null; end if;
  if new.role = 'contractor' and new.vendor_id is null then
    raise exception 'Choose the vendor this contractor works for' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger normalize_member before insert or update on public.project_members
  for each row execute function app.normalize_member();

-- Live updates: a person's open app hears about their own membership changes (RLS applies).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'project_members') then
    alter publication supabase_realtime add table public.project_members;
  end if;
exception when undefined_object then null;  -- local Postgres without the Supabase publication
end $$;
