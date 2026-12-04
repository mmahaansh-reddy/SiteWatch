import { NextResponse } from "next/server";

/**
 * Short sign-in link used by the WhatsApp invite button: /auth/wa/<type>.<token hash>.
 * WhatsApp template buttons take one URL-safe value, so the type and hash travel as a single path
 * segment and are handed to /auth/confirm (which verifies the token and signs the person in).
 */
export function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { origin } = new URL(request.url);
  return params.then(({ code }) => {
    const m = /^(invite|magiclink)\.([a-f0-9]{20,128})$/i.exec(code);
    if (!m) return NextResponse.redirect(`${origin}/login?error=invite`);
    return NextResponse.redirect(`${origin}/auth/confirm?token_hash=${m[2]}&type=${m[1]}&next=%2F`);
  });
}
