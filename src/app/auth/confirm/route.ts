import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { createServerSupabase } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["invite", "magiclink", "signup", "email", "recovery", "email_change"];

/**
 * Invitation / sign-in link landing (token-hash flow). The link in an invite email comes here:
 * verifying the one-time token signs the person in and sets the session cookie, so the same
 * link both accepts the invitation and signs them in.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }
  return NextResponse.redirect(`${origin}/login?error=invite`);
}
