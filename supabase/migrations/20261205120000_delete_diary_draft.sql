-- Delete a diary entry that is still a DRAFT (submitted entries are a permanent record).
-- Allowed for whoever can edit it: the author (Site Engineer) or PM / Admin.
-- Removes its workforce lines (cascade) and photo records; returns the photo file paths so the
-- app can delete the files from Storage (the storage schema can't be written from SQL).
create or replace function public.delete_diary_draft(p_diary uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  d public.site_diary_entries%rowtype;
  v_paths text[];
begin
  select * into d from public.site_diary_entries where id = p_diary;
  if not found then
    raise exception 'That diary entry no longer exists' using errcode = '22023';
  end if;
  if not (app.is_manager(d.project_id)
          or (d.author_id = (select auth.uid()) and app.has_role(d.project_id, 'site_engineer'))) then
    raise exception 'You can only delete your own diary drafts' using errcode = '42501';
  end if;
  if d.status <> 'draft' then
    raise exception 'A submitted diary entry can''t be deleted' using errcode = '42501';
  end if;

  with gone as (
    delete from public.attachments
    where project_id = d.project_id and entity_type = 'diary' and entity_id = d.id
    returning storage_path
  )
  select coalesce(array_agg(storage_path), '{}') into v_paths from gone;

  delete from public.site_diary_entries where id = d.id;
  return v_paths;
end $$;
revoke all on function public.delete_diary_draft(uuid) from public, anon;
grant execute on function public.delete_diary_draft(uuid) to authenticated;
