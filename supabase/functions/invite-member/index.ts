// SiteWatch — invite someone to a project (FR-8.2).
//
// Called by an Admin from Users & Audit. Creates the person's account if needed, adds them to the
// project with the chosen role, and emails them a one-time link that ALSO signs them in.
// The link goes to SiteWatch's /auth/confirm (token hash flow), not to Supabase directly.
//
// Email: if the SMTP_USER / SMTP_PASS / SMTP_FROM function secrets are set, this function sends its own
// HTML email. Otherwise it asks Supabase Auth to send the "Invite user" template through
// Authentication → Emails → SMTP Settings (template link: {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite).
// WhatsApp: if WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set (WhatsApp Business Platform / Cloud API),
// the invite is also sent automatically to the person's WhatsApp number as the approved template
// WHATSAPP_TEMPLATE (default "sitewatch_invite", language WHATSAPP_TEMPLATE_LANG, default "en"):
//   body {{1}} inviter, {{2}} project, {{3}} role; URL button https://sitewatch-hq.vercel.app/auth/wa/{{1}}
// The link is always returned too, so the Admin can also share it by hand.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import nodemailer from "npm:nodemailer@6.9.16";

const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://sitewatch-hq.vercel.app").replace(/\/$/, "");
const ROLE_LABELS: Record<string, string> = {
  pm: "Founder's Office / PM",
  admin: "Admin",
  site_engineer: "Site Engineer",
  contractor: "Contractor",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ── who is asking? ──────────────────────────────────────────────────────────
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who.user) return json({ error: "Sign in again." }, 401);
  const caller = who.user;

  let body: { projectId?: string; email?: string; role?: string; vendorId?: string | null; phone?: string | null };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request." }, 400);
  }
  const projectId = String(body.projectId ?? "");
  const email = String(body.email ?? "").trim().toLowerCase();
  const role = String(body.role ?? "");
  const vendorId = role === "contractor" ? (body.vendorId ?? null) : null;
  // WhatsApp number for the invite: E.164 (+countrycode…). Optional.
  const phone = String(body.phone ?? "").replace(/[\s\-().]/g, "") || null;
  if (phone && !/^\+[1-9][0-9]{7,14}$/.test(phone)) {
    return json({ error: "Enter the phone with country code, e.g. +91 98765 43210." }, 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email." }, 400);
  if (!(role in ROLE_LABELS)) return json({ error: "Choose a role." }, 400);
  if (role === "contractor" && !vendorId) return json({ error: "Choose the contractor's vendor." }, 400);

  // Only an Admin of this project (or a platform admin) may invite — same rule as the app.
  const [{ data: callerProfile }, { data: callerMember }, { data: project }] = await Promise.all([
    admin.from("profiles").select("full_name, email, is_platform_admin").eq("id", caller.id).maybeSingle(),
    admin.from("project_members").select("role").eq("project_id", projectId).eq("user_id", caller.id).maybeSingle(),
    admin.from("projects").select("id, name, code, location").eq("id", projectId).maybeSingle(),
  ]);
  if (!project) return json({ error: "Project not found." }, 404);
  if (!callerProfile?.is_platform_admin && callerMember?.role !== "admin") {
    return json({ error: "Only an Admin can invite people." }, 403);
  }
  if (vendorId) {
    const { data: v } = await admin.from("vendors").select("id").eq("id", vendorId).eq("project_id", projectId).maybeSingle();
    if (!v) return json({ error: "That vendor isn't on this project." }, 400);
  }

  // ── who is being invited? ───────────────────────────────────────────────────
  const inviterName = callerProfile?.full_name || callerProfile?.email || "Your SiteWatch Admin";
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  let authUser = existing ? (await admin.auth.admin.getUserById(existing.id)).data.user : null;
  // Has this person ever used SiteWatch? If not, they get an invitation (and a pending-invite record).
  const hasJoined = !!(authUser?.last_sign_in_at || authUser?.email_confirmed_at);
  const meta = { invited_by: inviterName, project_name: project.name, role_label: ROLE_LABELS[role] };

  const smtpUser = Deno.env.get("SMTP_USER");
  const smtpPass = Deno.env.get("SMTP_PASS");
  const from = Deno.env.get("SMTP_FROM") ?? smtpUser;
  const ownSmtp = !!(smtpUser && smtpPass && from);
  let status = "link_only";

  // ── 1. email through Supabase Auth (uses Authentication → Emails → SMTP Settings and the
  //       "Invite user" template) when this function has no SMTP secrets of its own ──────────
  if (!ownSmtp && !hasJoined) {
    if (authUser) {
      await admin.auth.admin.updateUserById(authUser.id, { user_metadata: { ...(authUser.user_metadata ?? {}), ...meta } });
    }
    const inv = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: SITE_URL, data: meta });
    if (inv.error) status = `failed: ${inv.error.message}`.slice(0, 200);
    else {
      status = "sent";
      authUser = inv.data.user ?? authUser;
    }
  }

  // ── 2. the shareable sign-in link (WhatsApp / copy). A magic-link token is separate from the
  //       invite token, so the emailed link and this one both work. ───────────────────────────
  const link = await admin.auth.admin.generateLink({
    type: authUser ? "magiclink" : "invite",
    email,
    options: { redirectTo: SITE_URL, data: authUser ? undefined : meta },
  });
  if (link.error || !link.data?.user) return json({ error: link.error?.message ?? "Couldn't create the invitation." }, 500);
  const userId = link.data.user.id;
  const { hashed_token, verification_type } = link.data.properties;
  const url = `${SITE_URL}/auth/confirm?token_hash=${encodeURIComponent(hashed_token)}&type=${encodeURIComponent(verification_type)}&next=%2F`;

  // Profile is created by the auth trigger; make sure it exists before adding the membership.
  await admin.from("profiles").upsert({ id: userId, email, full_name: email.split("@")[0] }, { onConflict: "id", ignoreDuplicates: true });

  const member = await admin
    .from("project_members")
    .upsert({ project_id: projectId, user_id: userId, role, vendor_id: vendorId, added_by: caller.id }, { onConflict: "project_id,user_id" });
  if (member.error) return json({ error: member.error.message }, 400);
  if (phone) await admin.from("profiles").update({ phone }).eq("id", userId);

  // ── 3. email through this function's own SMTP secrets (custom HTML), when set ────────────
  if (ownSmtp) {
    const projectLine = [project.name, project.location].filter(Boolean).join(" · ");
    const subject = `${inviterName} invited you to ${project.name} on SiteWatch`;
    const text = [
      `Hi,`,
      ``,
      `${inviterName} has added you to "${project.name}" on SiteWatch as ${ROLE_LABELS[role]}.`,
      ``,
      `Open this link to accept and sign in (no password needed):`,
      url,
      ``,
      `The link works once and expires soon. If it has expired, go to ${SITE_URL} and sign in with ${email} — you're already on the project.`,
    ].join("\n");
    const html = `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;padding-bottom:4px">Site<span style="color:#ea580c">Watch</span></td></tr>
<tr><td style="font-size:18px;font-weight:bold;padding:16px 0 8px">You're invited to ${escapeHtml(project.name)}</td></tr>
<tr><td style="font-size:15px;line-height:1.5;padding-bottom:4px"><b>${escapeHtml(inviterName)}</b> added you to this project as <b>${escapeHtml(ROLE_LABELS[role])}</b>.</td></tr>
${projectLine && projectLine !== project.name ? `<tr><td style="font-size:13px;color:#78716c;padding-bottom:8px">${escapeHtml(projectLine)}</td></tr>` : ""}
<tr><td style="padding:20px 0"><a href="${url}" style="background:#ea580c;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">Accept &amp; sign in</a></td></tr>
<tr><td style="font-size:13px;color:#78716c;line-height:1.5">No password needed — this button signs you in. It works once and expires soon.
If it has expired, open <a href="${SITE_URL}" style="color:#ea580c">${SITE_URL.replace(/^https?:\/\//, "")}</a> and sign in with ${escapeHtml(email)}; you're already on the project.</td></tr>
</table></td></tr></table></body></html>`;
    try {
      const transport = nodemailer.createTransport({
        host: Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com",
        port: Number(Deno.env.get("SMTP_PORT") ?? 587),
        secure: Number(Deno.env.get("SMTP_PORT") ?? 587) === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transport.sendMail({ from: `SiteWatch <${from}>`, to: email, replyTo: callerProfile?.email ?? undefined, subject, text, html });
      status = "sent";
    } catch (e) {
      status = `failed: ${(e as Error).message}`.slice(0, 200);
    }
  }

  // ── 4. WhatsApp (automatic), when the WhatsApp Business Platform is connected ─────────────
  const { data: target } = await admin.from("profiles").select("phone").eq("id", userId).maybeSingle();
  const waTo = (phone ?? target?.phone ?? "").replace(/^\+/, "");
  const waToken = Deno.env.get("WHATSAPP_TOKEN");
  const waPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  let whatsapp = !waTo ? "no_phone" : !(waToken && waPhoneId) ? "not_set_up" : "sent";
  if (whatsapp === "sent") {
    try {
      const res = await fetch(`https://graph.facebook.com/${Deno.env.get("WHATSAPP_API_VERSION") ?? "v23.0"}/${waPhoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${waToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: waTo,
          type: "template",
          template: {
            name: Deno.env.get("WHATSAPP_TEMPLATE") ?? "sitewatch_invite",
            language: { code: Deno.env.get("WHATSAPP_TEMPLATE_LANG") ?? "en" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: inviterName },
                  { type: "text", text: project.name },
                  { type: "text", text: ROLE_LABELS[role] },
                ],
              },
              // Button URL = https://<site>/auth/wa/{{1}}; {{1}} = "<type>.<token hash>" (URL-safe).
              { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `${verification_type}.${hashed_token}` }] },
            ],
          },
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) whatsapp = `failed: ${out?.error?.error_user_msg ?? out?.error?.message ?? res.statusText}`.slice(0, 200);
    } catch (e) {
      whatsapp = `failed: ${(e as Error).message}`.slice(0, 200);
    }
  }

  // ── record the invitation (only for people who haven't used SiteWatch yet) ────────────────
  if (!hasJoined) {
  const { data: prev } = await admin
    .from("project_invites")
    .select("send_count, accepted_at")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  await admin.from("project_invites").upsert(
    {
      project_id: projectId,
      user_id: userId,
      email,
      role,
      vendor_id: vendorId,
      invited_by: caller.id,
      last_sent_at: new Date().toISOString(),
      send_count: (prev?.send_count ?? 0) + 1,
      email_status: status,
      whatsapp_status: whatsapp,
      accepted_at: prev?.accepted_at ?? null,
    },
    { onConflict: "project_id,user_id" },
  );
  }

  return json({
    // "sent" | "link_only" | "failed: …" | "active" (already uses SiteWatch; no email needed)
    status: hasJoined && status === "link_only" ? "active" : status,
    email,
    projectName: project.name,
    phone: phone ?? target?.phone ?? null,
    // "sent" | "no_phone" | "not_set_up" | "failed: …"
    whatsapp,
    inviterName,
    // The Admin can also share it on WhatsApp (or directly when email isn't set up).
    link: url,
  });
});
