-- Invitations (FR-8.2): add people who haven't signed in yet; they're emailed a link that also signs them in.

create table public.project_invites (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  email         text not null,
  role          public.member_role not null,
  vendor_id     uuid references public.vendors (id),
  invited_by    uuid references public.profiles (id),
  invited_at    timestamptz not null default now(),
  last_sent_at  timestamptz,
  send_count    integer not null default 0,
  -- 'sent' (emailed), 'link_only' (email not configured; admin shares the link), or 'failed: …'
  email_status  text,
  accepted_at   timestamptz,
  unique (project_id, user_id)
);
create index project_invites_user_idx on public.project_invites (user_id);

alter table public.project_invites enable row level security;
-- Admins of the project see invitations; people see their own. Writes come from the invite function only.
create policy invites_read on public.project_invites for select to authenticated
  using (app.has_role(project_id, 'admin') or user_id = (select auth.uid()));
revoke insert, update, delete on public.project_invites from authenticated, anon;

create trigger audit after insert or update or delete on public.project_invites
  for each row execute function app.audit_row();

-- The first time an invited person signs in (by the invite link or the normal sign-in page),
-- their invitations count as accepted.
create or replace function app.mark_invites_accepted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.last_sign_in_at is not null and new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.project_invites set accepted_at = coalesce(accepted_at, now())
     where user_id = new.id and accepted_at is null;
  end if;
  return null;
end $$;
create trigger on_auth_user_signed_in after update of last_sign_in_at on auth.users
  for each row execute function app.mark_invites_accepted();

-- Removing someone from the project withdraws their pending invitation too.
create or replace function app.drop_invite_with_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.project_invites where project_id = old.project_id and user_id = old.user_id and accepted_at is null;
  return null;
end $$;
create trigger drop_invite_with_member after delete on public.project_members
  for each row execute function app.drop_invite_with_member();
