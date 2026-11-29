-- PM / Admin can remove a wrong or duplicate photo (file row; the storage object has its own policy).
create policy attachments_delete on public.attachments for delete to authenticated
  using (app.is_manager(project_id));
