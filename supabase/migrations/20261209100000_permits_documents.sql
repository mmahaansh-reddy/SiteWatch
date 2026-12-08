-- Permits & documents archive (FR-9.2, FR-13.1–13.5).

-- 1. Document files are only readable by people who can see the document --------------------
--    (contractors see only their own vendor's documents; the generic "members read" rule used to
--    let any project member open any file under the project folder).
drop policy if exists "project files: members read" on storage.objects;
create policy "project files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files'
         and (storage.foldername(name))[2] is distinct from 'documents'
         and app.is_member(app.try_uuid((storage.foldername(name))[1])));
create policy "project files: document readers" on storage.objects for select to authenticated
  using (bucket_id = 'project-files'
         and (storage.foldername(name))[2] = 'documents'
         and exists (select 1 from public.document_versions v where v.storage_path = storage.objects.name));
-- Only PM / Admin upload document files.
drop policy if exists "project files: members upload" on storage.objects;
create policy "project files: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files'
              and app.is_member(app.try_uuid((storage.foldername(name))[1]))
              and ((storage.foldername(name))[2] is distinct from 'documents'
                   or app.is_manager(app.try_uuid((storage.foldername(name))[1]))));

-- 2. Search covers tags and file names too -------------------------------------------------
create index if not exists documents_project_idx on public.documents (project_id, category);
create index if not exists document_versions_doc_idx on public.document_versions (document_id, version desc);
create index if not exists permits_project_idx on public.permits (project_id, valid_until);

-- 3. Permit validity -------------------------------------------------------------------------
alter table public.permits drop constraint if exists permits_valid_after_approval;
alter table public.permits add constraint permits_valid_after_approval
  check (valid_until is null or approved_on is null or valid_until >= approved_on);

-- 4. Expiry reminders (FR-13.3) ----------------------------------------------------------------
--    Daily: approved permits past their validity become "expired"; PM / Admin get a reminder once
--    a permit is within its lead time (the permit's own reminder_days, else the project default).
create or replace function app.permit_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer := 0;
  p record;
begin
  update public.permits set status = 'expired'
   where status = 'approved' and valid_until is not null and valid_until < v_today;

  for p in
    select pe.id, pe.project_id, pe.permit_type, pe.valid_until,
           pe.valid_until - v_today as days_left
      from public.permits pe join public.projects pr on pr.id = pe.project_id
     where pe.status in ('approved', 'expired') and pe.valid_until is not null and not pr.is_archived
       and pe.valid_until - v_today <= coalesce(pe.reminder_days, pr.permit_reminder_days)
       and pe.valid_until - v_today >= -30
  loop
    insert into public.notifications (user_id, project_id, kind, title, body, entity_type, entity_id, dedupe_key)
    select m.user_id, p.project_id, 'permit_expiry',
           case when p.days_left < 0 then 'Permit expired' else 'Permit expiring soon' end,
           p.permit_type || case when p.days_left < 0 then ' expired on ' else ' expires on ' end
             || to_char(p.valid_until, 'DD-Mon-YYYY')
             || case when p.days_left >= 0 then ' (' || p.days_left || ' days left)' else '' end,
           'permit', p.id,
           'permit-' || p.id || '-' || p.valid_until || case when p.days_left < 0 then '-expired' else '' end
      from public.project_members m
     where m.project_id = p.project_id and m.role in ('pm', 'admin')
    on conflict (user_id, dedupe_key) do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function app.permit_reminders() from public, anon, authenticated;

-- Run it every morning (06:00 IST = 00:30 UTC) where pg_cron is available.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'sitewatch-permit-reminders';
  perform cron.schedule('sitewatch-permit-reminders', '30 0 * * *', 'select app.permit_reminders()');
exception when others then
  raise notice 'pg_cron not available (%); permit reminders are shown in the app only', sqlerrm;
end $$;
