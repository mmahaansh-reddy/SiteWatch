/**
 * How SiteWatch signs people in.
 *
 * "link" — TEMPORARY. Supabase's built-in email can only send its default template (a sign-in link)
 *          until custom SMTP is connected (see docs/email-setup-google-workspace.md).
 * "code" — Target. 6-digit code only. Switch to this once SMTP is set up and the
 *          Magic Link + Confirm signup templates use {{ .Token }} (supabase/templates/sign-in-code.html).
 */
export const SIGN_IN_METHOD: "link" | "code" = "link";
