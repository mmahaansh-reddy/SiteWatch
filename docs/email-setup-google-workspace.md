# Part 3 (later): send SiteWatch sign-in codes through Google Workspace

Until this is done, Supabase's built-in sender only emails members of the Supabase organisation,
a few messages per hour. Site engineers and contractors will not receive codes.

## What you need
- A Google Workspace mailbox to send from, e.g. **noreply@foxsense.io** (a normal user or a group alias).
- Google Workspace admin access (for SMTP relay) **or** 2-Step Verification on that mailbox (for an App Password).

## Option A — App Password on a mailbox (simplest)
1. Sign in to the sending mailbox (e.g. noreply@foxsense.io) → **Google Account → Security**.
2. Turn on **2-Step Verification** (required for App Passwords).
3. **Security → App passwords** → create one named `SiteWatch Supabase` → copy the 16-character password.
   (If "App passwords" is missing, a Workspace admin must allow it: Admin console → Security → Authentication → *Less secure apps / App passwords* policy.)
4. In Supabase → project **sitewatch** → **Authentication → Emails → SMTP Settings** → enable **custom SMTP**:

   | Field | Value |
   |---|---|
   | Sender email | `noreply@foxsense.io` |
   | Sender name | `SiteWatch` |
   | Host | `smtp.gmail.com` |
   | Port | `587` |
   | Username | `noreply@foxsense.io` |
   | Password | the 16-character App Password |
   | Minimum interval | `30` seconds |

5. Save. Then **Authentication → Rate Limits** → raise *emails per hour* (e.g. 100).

Gmail sending limit: ~2,000 messages/day per Workspace user — far above SiteWatch's needs.

## Option B — Workspace SMTP relay (admin, no password stored)
1. Admin console → **Apps → Google Workspace → Gmail → Routing → SMTP relay service** → *Add*.
2. Allowed senders: *Only addresses in my domains*; Authentication: *Require SMTP authentication*; *Require TLS*.
3. Supabase SMTP: Host `smtp-relay.gmail.com`, Port `587`, Username/Password = a Workspace user + its App Password.

## Deliverability (recommended)
- In your DNS for foxsense.io confirm **SPF** includes `include:_spf.google.com` and **DKIM** is enabled
  (Admin console → Apps → Gmail → Authenticate email). Add a **DMARC** record if missing.

## Test
1. Ask a teammate (not in the Supabase organisation) to sign in at https://sitewatch-foxsense.vercel.app.
2. They should receive "Your SiteWatch sign-in code" within a minute.
3. Add them under **Users & Audit → People on this project** with their role.
