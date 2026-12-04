-- Diary photos can be removed by whoever can edit the entry: its author (Site Engineer, while the
-- entry is a draft or when editing it after submission) — PM / Admin already can (attachments_delete).
create policy attachments_delete_diary on public.attachments for delete to authenticated
  using (
    entity_type = 'diary'
    and exists (
      select 1 from public.site_diary_entries d
      where d.id = attachments.entity_id
        and d.project_id = attachments.project_id
        and d.author_id = (select auth.uid())
        and app.has_role(d.project_id, 'site_engineer')
    )
  );

-- The file itself: <project_id>/diary/<diary_id>/<file>
create policy "project files: diary author delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (storage.foldername(name))[2] = 'diary'
    and exists (
      select 1 from public.site_diary_entries d
      where d.id = app.try_uuid((storage.foldername(name))[3])
        and d.project_id = app.try_uuid((storage.foldername(name))[1])
        and d.author_id = (select auth.uid())
        and app.has_role(d.project_id, 'site_engineer')
    )
  );
