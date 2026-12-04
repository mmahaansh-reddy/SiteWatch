-- Phone numbers for people on a project (used to send the invitation on WhatsApp).
-- People edit their own profile; a project's Admin may set the phone of someone on that project.

create or replace function public.set_member_phone(p_project uuid, p_user uuid, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[\s\-().]', '', 'g'), '');
begin
  if not app.has_role(p_project, 'admin') then
    raise exception 'Only an Admin can change people''s phone numbers' using errcode = '42501';
  end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = p_user) then
    raise exception 'That person isn''t on this project' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter the phone with country code, e.g. +91 98765 43210' using errcode = '22023';
  end if;
  update public.profiles set phone = v_phone where id = p_user;
  return v_phone;
end $$;

revoke all on function public.set_member_phone(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_phone(uuid, uuid, text) to authenticated;
