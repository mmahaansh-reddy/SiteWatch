/** Turn Supabase/Postgres errors into messages a site user can act on. */
export function friendlyError(error: { message?: string; code?: string; details?: string } | null | undefined): string {
  if (!error) return "Something went wrong. Please try again.";
  const msg = error.message ?? "";
  switch (error.code) {
    case "42501":
      // Our own trigger messages are already written for people; RLS ones aren't.
      return msg.includes("row-level security") ? "Your role isn't allowed to do this." : msg;
    case "23505":
      return "That already exists (duplicate name or number).";
    case "23503":
      return "This is linked to other records, so it can't be changed this way.";
    case "23514":
      // Our trigger messages are plain sentences; generic check-constraint text isn't.
      return /violates check constraint/i.test(msg) ? "Some values aren't valid. Check dates and numbers." : msg;
    case "PGRST116":
      return "Record not found, or you don't have access to it.";
  }
  if (/fetch|network/i.test(msg)) return "No connection. Check your internet and try again.";
  return msg || "Something went wrong. Please try again.";
}
