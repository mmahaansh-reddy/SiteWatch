-- Supabase security advisor 0011: pin search_path on trigger/helper functions.
alter function app.try_uuid(text)            set search_path = '';
alter function app.touch_updated_at()        set search_path = '';
alter function app.guard_activity()          set search_path = '';
alter function app.normalize_activity()      set search_path = '';
alter function app.guard_approval()          set search_path = '';
alter function app.stamp_decision()          set search_path = '';
alter function app.next_document_version()   set search_path = '';
alter function app.guard_warranty()          set search_path = '';
