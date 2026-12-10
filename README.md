# SiteWatch

**SiteWatch** is a site & construction management web app. Front-end implementation of the **Site & Construction Management Platform PRD v1.1**
(Foxsense Innovations – Founder's Office, 24 Jul 2026).
Reference project: *Proposed Commercial Building for M/S. Foxsense, Vellanaipatti Road, Coimbatore.*

> **New project?** See [9c. Setting up a new project — what to add first](#9c-setting-up-a-new-project--what-to-add-first-plain-language-guide).
>
> **Status:** T0–T4 ✅ · T6 ✅ · Role-based access ✅ · **Supabase backend live** (real logins, shared data, RLS) → T7 next.
> **Delivery target:** feature-complete front-end in **2 weeks** (by ~03 Dec 2026), deployed on Vercel.

---

## 1. What this release is (and isn't)

| | This release (V1-local) | Later (V1-production) |
|---|---|---|
| UI | Next.js web app, responsive: **PM dashboard** + **mobile-friendly site views** | Same UI, unchanged |
| Data | Stored **in the browser** (no server DB) | Postgres + API, swapped in behind the same data layer |
| Users | Role switcher (pick a user/role), no real login | Real auth, server-enforced roles |
| Sharing data between people | ❌ Each browser has its own copy (JSON export/import as stopgap) | ✅ Shared |
| Notifications | In-app notification centre | Push / email / WhatsApp |

**Important limitation:** with browser storage, a site engineer's updates on their phone are *not visible*
to the PM on their laptop. This release is therefore a **working, demo-able and testable product**,
not yet a multi-user production system. Everything is built so the database can be added later
**without rewriting the UI** (see §3.3).

---

## 2. Tech stack decisions

| Area | Decision | Why |
|---|---|---|
| Framework | **Next.js** (latest stable, App Router) + **TypeScript (strict)** | Requested; Vercel-native |
| Styling | **Tailwind CSS** + **shadcn/ui** (Radix primitives) + `lucide-react` icons | Requested; accessible components we own in-repo |
| Browser storage | **IndexedDB** via a small built-in adapter + zustand `persist` (Dexie deferred) | `localStorage` caps at ~5 MB and can't hold photos/PDFs. IndexedDB is still local browser storage, holds blobs, and is async. A tiny `localStorage` key holds only UI prefs (current user, project, theme). |
| Validation | **Zod** schemas for every entity | One source of truth for types + form validation + future API contracts |
| Forms | `react-hook-form` + Zod resolver | Low-typing, validated forms |
| Data reads | `dexie-react-hooks` (`useLiveQuery`) | Reactive UI on local data, no extra state library |
| UI state | **Zustand** (session: current user/project, filters) | Small, simple |
| Tables | **TanStack Table** + `@tanstack/react-virtual` | Sorting/filtering; smooth with hundreds of rows (NFR-2) |
| Gantt | **Custom-built** (CSS grid + SVG, virtualised) | Full control over phase grouping, vendor colours, baseline vs actual, delay flags; avoids heavy/unmaintained libs |
| Charts | shadcn **Charts** (Recharts) | Matches design system |
| Dates | `date-fns`; display `DD-MMM-YY` (as in the PRD/schedule) | |
| Money | Stored as **integer paise**; shown as ₹ with Indian grouping (₹12,34,567) | No floating-point errors |
| Exports | Excel: `exceljs`; PDF: print-optimised routes (`window.print`) | No server needed |
| Sharing (DPR) | PDF download + **WhatsApp share link** (`wa.me` with summary text) + `mailto:` | FR-6.2 without a backend |
| Offline / install | PWA manifest + service worker (Serwist) | App opens with no signal; data is already local |
| Testing | **Vitest** (domain logic) + **Playwright** (smoke flows) | |
| Quality | ESLint, Prettier, `tsc --noEmit` in CI | |
| Hosting | **Vercel** (details to be provided by owner) | Requested |

---

## 3. Architecture

### 3.1 Folder layout
```
src/
  app/
    (dashboard)/          # PM / Admin web views (sidebar layout)
      dashboard/ schedule/ gantt/ budget/ vendors/ materials/
      diary/ equipment/ change-orders/ documents/ payments/
      warranty/ reports/ notifications/ admin/
    (site)/site/          # Mobile-first views for Site Engineer / Contractor
    print/                # Print-optimised report pages (PDF export)
  components/ui/          # shadcn components
  components/<module>/    # Feature components
  domain/                 # Pure TS: schemas, calculations, rules (no React)
    schemas/  calc/  rules/  permissions.ts
  data/
    db.ts                 # Dexie database + migrations
    repositories/         # One repo per entity (the only code that touches storage)
    audit.ts              # Audit + change-history writer
    seed/                 # Foxsense reference project seed data
    backup.ts             # Full JSON export / import
  lib/                    # formatters (₹, dates), utils
  stores/                 # Zustand session store
```

### 3.2 Layering rules
1. **UI → repositories → Dexie.** Components never touch IndexedDB directly.
2. **All business logic lives in `src/domain/`** as pure functions (variance, budget rollups,
   milestone triggers, alerts). Unit-tested, and reusable on a server later.
3. **Every write goes through the repository**, which (a) validates with Zod, (b) checks
   permissions, (c) writes an **audit entry** with field-level old→new values (FR-1.10, FR-8.3, NFR-8).

### 3.3 Path to a real database
Repositories implement a common interface (`list / get / create / update / remove`).
Moving to production = add an `ApiRepository` implementation backed by a server (e.g. Postgres via
Supabase/Neon + Next.js route handlers) and switch one config flag. Schemas, rules, permissions
and UI stay as they are.

### 3.4 Roles & permissions
`domain/permissions.ts` encodes PRD §6 as a single matrix: `can(user, action, module, record?)`.
Used to hide/disable UI *and* re-checked inside repositories. "Own" scope (e.g. a contractor sees only
their own activities/payments) is resolved via the user's vendor / assignment links.

### 3.5 Key domain rules (from the PRD)
- **Delay flag (FR-1.5):** delayed if `actualEnd` or *projected end* > `plannedEnd`.
  Projected end = actual start + planned duration ÷ (progress rate), floored at today.
- **Soft dependencies (FR-1.9):** predecessor conflicts show a warning, never block a save.
- **Floor template (FR-1.3):** clone a phase's activity sequence to another floor with a date offset
  and relinked predecessors.
- **Baseline vs current (FR-12.4):** activities and BOQ lines keep immutable **baseline** fields;
  approved change orders adjust **current** fields only. Variance reports show both
  "vs baseline" and "vs current".
- **Payment milestones (FR-14):** status auto-moves *Not Due → Due* when the linked phase/activity
  reaches 100 %; projected due date uses the schedule projection (FR-14.4).
- **Thresholds (FR-2.5, 6.3, 7.2, 13.3):** budget %, critical-delay days, and permit-expiry lead time
  are per-project settings (defaults: 90 %, 3 days, 30 days).

---

## 4. Development plan (one task at a time)

Each task is small, self-contained, ends in a working app, and is committed separately.
"Must" requirements are prioritised; "Could" items are done only if time remains.

| # | Task | PRD coverage | Done when |
|---|---|---|---|
| **T0** | Plan + decisions (this README) | — | ✅ Done |
| **T1** | Scaffold: Next.js + TS strict + Tailwind + shadcn/ui, lint/format, app shell (sidebar, top bar, project & user switcher, light/dark) | — | ✅ Written · build pending |
| **T2** | Domain schemas (Zod) for all 18 entities in PRD §5 + formatters (₹, dates) | §5 | ✅ Core entities (project, phase, activity, vendor, remark, audit) · rest added per module |
| **T3** | Data layer: Dexie DB, repositories, audit/change-history, JSON backup/restore, "reset demo data" | FR-1.10, 8.3, NFR-6, NFR-8 | ✅ IndexedDB store, audit trail, JSON backup/restore, demo reset, clear |
| **T4** | Seed data: Foxsense project, phases (Appendix A), activities, vendors, materials, sample BOQ | §8 | ✅ 9 phases, 66 activities, 7 vendors, 4 exception remarks |
| **T5** | Users, roles, permissions matrix, multi-project switching, admin user screen | FR-8.1–8.2, NFR-4 | Permissions ✅ done early · user CRUD + audit viewer pending |
| **T6** | Schedule: phases & activities CRUD, floor-template cloning, soft predecessor warnings, remarks | FR-1.1–1.3, 1.6, 1.9 | ✅ Done |
| **T7** | Site (mobile) view: my current/upcoming activities, update dates/%/remarks, photo capture | FR-1.4, 1.8, 9.1, 9.3, NFR-7 | ◐ Progress updates + remarks live in site view; photos pending |
| **T8** | Gantt: phase grouping, planned vs actual bars, delay flags, vendor ownership, filters, change history | FR-1.5, 1.7, 4.5 | 300+ activities render smoothly |
| **T9** | Vendors, work orders, BOQ, invoices + approval workflow, budget vs actual rollups | FR-2.1–2.4, 4.1–4.3 | ◐ Vendor master (FR-4.1) done; BOQ/invoices pending |
| **T10** | Payment milestones (phase-linked, auto-Due, early/late reasons), upcoming-payments view, budget threshold alerts | FR-2.5–2.6, 14.1–14.5 | Completing a phase flips milestone to Due |
| **T11** | Materials: master, indents + approval, receipts (with challan photo), consumption, low-stock | FR-3.1–3.7 | Stock updates on receipt/consumption |
| **T12** | Site diary (auto-filled from day's updates), labour by trade, equipment register + usage/idle + cost | FR-5.1, 10.1–10.5, 11.1–11.5 | Missing-diary days flagged |
| **T13** | Change orders: lifecycle, cost/schedule impact, baseline retention, cumulative log | FR-12.1–12.5 | Baseline untouched after approval |
| **T14** | Documents & permits archive: register, uploads with versions, vendor tags, search, expiry reminders | FR-9.2, 13.1–13.5 | Re-upload keeps old versions |
| **T15** | Warranty / DLP: items, status, response time, DLP expiry per trade, retention link, summary | FR-15.1–15.5 | DLP expiry alerts appear |
| **T16** | Dashboard KPIs + reports: DPR (PDF/WhatsApp/email), critical delays, floor/trade comparison, labour trend, Excel/PDF exports | FR-2.7, 5.2, 6.1–6.5 | DPR exports as PDF |
| **T17** | Notification centre + per-project thresholds/recipients | FR-7.1–7.2 | All 5 alert types generated |
| **T18** | PWA/offline install, accessibility, performance, error boundaries, empty states | NFR-1, 2, 5, 7 | Lighthouse ≥ 90 (PWA, a11y) |
| **T19** | Test pass (Vitest + Playwright smoke), QA against every "Must" FR | all | Checklist green |
| **T20** | Vercel deployment + handover notes | — | Live URL |

### Indicative 2-week schedule
| Days | Tasks |
|---|---|
| 1 | T1, T2 |
| 2 | T3, T4 |
| 3 | T5, T6 |
| 4 | T7 |
| 5 | T8 |
| 6 | T9 |
| 7 | T10, T11 |
| 8 | T12 |
| 9 | T13, T14 |
| 10 | T15, T16 |
| 11 | T16 (cont.), T17 |
| 12 | T18 |
| 13 | T19 |
| 14 | T20 + buffer |

---

## 5. After this release: making it production-ready

1. **Backend & DB** — Postgres (Supabase or Neon) + API routes; `ApiRepository` swap (§3.3).
2. **Auth** — real login (email OTP / phone OTP for site staff), server-side permission checks.
3. **File storage** — S3/R2/Supabase Storage for photos, drawings and certificates.
4. **Offline sync** — local-first writes queued in IndexedDB and synced to the server with conflict rules
   (last-write-wins per field + audit trail).
5. **Notifications** — web push, email (e.g. Resend), WhatsApp Business API.
6. **Ops** — automated backups, monitoring (Sentry), rate limiting, encrypted storage at rest (NFR-3, NFR-6).
7. **Native app (optional)** — wrap/port site views with Expo if PWA camera/background upload proves limiting on iOS.

---

## 6. Working agreements

- Work proceeds **one task at a time**; each task is reported back before the next starts.
- Each task is kept small so the working context stays well within limits.
- Model choice is controlled by the owner in the model picker (Claude can't switch its own model).
  Plan: Opus for T1–T17 (architecture/logic), Sonnet acceptable for UI-polish tasks (T18).

---

## 7. Open questions

| # | Question | Default if no answer |
|---|---|---|
| Q1 | Can you share the **actual program schedule** (79 activities, spreadsheet)? The PRD only has the phase summary. | Generate realistic activities from Appendix A |
| Q2 | Real **vendor list, BOQ and material list**, or sample data? | Realistic sample data, clearly marked |
| Q3 | OK to use **IndexedDB** (still in-browser) instead of strict `localStorage`? | IndexedDB |
| Q4 | Vercel: deploy via a **GitHub repo** (preferred) or the Vercel CLI with a token? | GitHub repo |
| Q5 | Any **branding** (logo, colours)? | Neutral theme with an accent colour |
| Q6 | Default **retention %** and **DLP periods** per trade? | 5 % retention; 12-month DLP |
| Q7 | Site diary **weather**: manual pick-list or auto-fetched? | Manual pick-list (no API needed) |
| Q8 | Should **Admin** also be able to approve (indents, invoices, change orders, payments)? | No — PM only |

---

## 8. Getting started

**Live app:** https://sitewatch-hq.vercel.app (production; public). Every push to `main` deploys automatically; preview builds stay behind Vercel login.


```bash
npm install
npm run dev        # http://localhost:3000  → redirects to /dashboard
npm run build      # production build
npm run typecheck && npm run lint
```
Requires Node ≥ 20.9. Pages: `/dashboard` (PM/Admin), `/site` (mobile view for site staff);
every other sidebar module shows an "Under construction" placeholder until its task ships.

> ⚠️ T1 was written in an environment without package-registry access, so it has been
> syntax-checked but **not yet installed or built**. The first `npm install && npm run build`
> (locally or on Vercel) is the verification step; dependency versions are caret ranges and
> `package-lock.json` will be generated on that first install.

---

## 9. Sign-in & access

- **Login:** `/login` → email. **Temporarily by link** (Supabase's built-in email can't use custom templates); switches to a **6-digit code** once SMTP is set up — flip `SIGN_IN_METHOD` in `src/lib/auth-config.ts` to `"code"`.
  Middleware (`src/middleware.ts`) sends signed-out visitors to `/login`.
- **Roles come from the database** (`project_members`); platform admins (`profiles.is_platform_admin`) also get Admin.
- **Adding people:** an Admin adds them under **Users & Audit → People on this project** (email, optional WhatsApp phone, role).
  Someone who has never signed in is invited: emailed a one-time sign-in link (once SMTP below is set), and the Admin
  can also send the same link on WhatsApp.
- **Supabase dashboard settings (manual — not available through the API tools):**
  1. (needs SMTP first) Authentication → Email Templates → **Magic Link** *and* **Confirm signup**: subject `Your SiteWatch sign-in code`,
     body from `supabase/templates/sign-in-code.html` (uses `{{ .Token }}`, no `{{ .ConfirmationURL }}`).
  2. ✅ Done: Site URL `https://sitewatch-hq.vercel.app`; redirect URL `https://sitewatch-hq.vercel.app/**`.
  3. **Email (SMTP)** — two places, same Google account. See 9a.

## 9a. Email setup (SMTP via Google)

SiteWatch sends two kinds of email, configured in two different places. Both use one Gmail / Google Workspace
address and a **Google App Password** (not the normal password — Google rejects it over SMTP).

**Get the App Password:** sign in as the sending account → <https://myaccount.google.com/apppasswords>
(2-Step Verification must be on) → name it `SiteWatch` → **Create** → copy the 16-character code.
If "App passwords" isn't offered on a Workspace account, the Workspace admin has disabled it.

**A. Sign-in emails** — Supabase → Authentication → Emails → **SMTP Settings** → turn on **Enable custom SMTP**:

| Field | Value |
|---|---|
| Host | `smtp.gmail.com` |
| Port | `587` |
| Username | full sending address, e.g. `you@foxsense.io` |
| Password | the 16-character App Password |
| Sender email | same as Username |
| Sender name | `SiteWatch` |
| Minimum interval | default, or `10` seconds |

Click **Save changes**. This also lifts the built-in "2 emails per hour" limit (the "Too many codes requested" error)
and lets you raise the per-hour limit under Authentication → Rate Limits.

**B. Invitation emails** — sent by the `invite-member` Edge Function. **With only form A filled in, this works:**
the function asks Supabase Auth to send the **Invite user** template (Authentication → Emails → Templates), which
goes out through form A's SMTP. That template is set to:

- Subject: `{{ .Data.invited_by }} invited you to {{ .Data.project_name }} on SiteWatch`
- Button link: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=%2F`
  (must go to `/auth/confirm`, not `{{ .ConfirmationURL }}`, so the link signs them in to the app).
  `{{ .Data.role_label }}` gives the role.

The WhatsApp / Copy link is a separate one-time magic-link token, so the emailed link and the WhatsApp link
both work.

*Optional:* to send the function's own branded HTML email instead, add these Edge Function secrets
(Supabase → Edge Functions → **Secrets** → *Add or replace secrets* → **Save**):

| Name | Value |
|---|---|
| `SMTP_USER` | the sending address, e.g. `you@foxsense.io` |
| `SMTP_PASS` | the same 16-character App Password |
| `SMTP_FROM` | `SiteWatch <you@foxsense.io>` |
| `SMTP_HOST` | *(optional)* defaults to `smtp.gmail.com` |
| `SMTP_PORT` | *(optional)* defaults to `587` (`465` = SSL) |

No redeploy is needed; the next invite or **Re-send** picks the secrets up. Until they are set, invites are
"link only": the Admin sees the link with **WhatsApp / Copy invite / Email from my app** buttons.

**C. WhatsApp invites (automatic)** — sent by `invite-member` through Meta's **WhatsApp Business Platform
(Cloud API)** when these Edge Function secrets are set. Until then the invite result offers a
**WhatsApp +91 …** button that opens the chat with the message pre-filled (you press Send).

1. **Meta setup** (business.facebook.com → WhatsApp Manager, or developers.facebook.com → your app → WhatsApp):
   a business portfolio, a WhatsApp Business account, and a **phone number used only for this**
   (it can't be on the normal WhatsApp / WhatsApp Business app at the same time). Add a payment method.
2. **Create a message template** — name `sitewatch_invite`, category **Utility**, language **English (en)**:
   - Body: `Hi, {{1}} has added you to {{2}} on SiteWatch as {{3}}. Tap the button below to accept and sign in. No password is needed, and the link works once.`
     (samples: `Mahaansh`, `Foxsense project`, `Contractor`)
   - Button: **Visit website**, text `Accept & sign in`, URL type **Dynamic**,
     URL `https://sitewatch-hq.vercel.app/auth/wa/{{1}}` (sample: `magiclink.abc123`).
   Wait for it to be **Approved**.
3. **Edge Function secrets:**

| Name | Value |
|---|---|
| `WHATSAPP_TOKEN` | a **permanent** access token (System User token with `whatsapp_business_messaging`) |
| `WHATSAPP_PHONE_NUMBER_ID` | the *Phone number ID* (not the phone number) from WhatsApp Manager → API setup |
| `WHATSAPP_TEMPLATE` | *(optional)* defaults to `sitewatch_invite` |
| `WHATSAPP_TEMPLATE_LANG` | *(optional)* defaults to `en` |

Cost (India): each delivered Utility template is billed by Meta per message (about ₹0.15 at the time of writing).
The button opens `/auth/wa/<type>.<token>`, which hands the one-time token to `/auth/confirm` and signs them in.
Result is stored in `project_invites.whatsapp_status` (`sent` / `no_phone` / `not_set_up` / `failed: …`).
"Sent" means Meta accepted it; delivery failures (e.g. number not on WhatsApp) only show in WhatsApp Manager.

**Check it worked:** re-send a pending invite (send icon on the person's row) — the result should say
*"Invitation emailed."* and `project_invites.email_status` becomes `sent` (`failed` shows the mail server's error).

**After SMTP works (optional):** switch sign-in to 6-digit codes — set the email templates in item 1 above, then
flip `SIGN_IN_METHOD` in `src/lib/auth-config.ts` to `"code"`.

## 9b. Adding data (what works now)

| Where | Who | What you can do |
|---|---|---|
| **Activities** (`/schedule`) | PM, Admin | Add/rename/delete phases; add/edit/delete/reorder activities; **Copy floor** with a date shift; **Import CSV** (template, preview, row-level validation, auto-creates phases, matches vendors & predecessors by name); **Export CSV** (Excel-ready, baseline/plan/actual, slip); filters by phase/status/trade/vendor/engineer; sorting; slip vs plan and vs baseline |
| **Gantt** (`/gantt`) | Everyone (own activities for site roles) | Week/month/quarter zoom; phase summary bars (collapsible); baseline (when re-planned), plan, actual and projected bars; progress fill; today line; filters; export |
| **Activity details** (click any activity — list, Gantt or site) | Everyone in scope | Dates table (baseline/planned/actual/projected), variance, predecessor & successors, **progress photos** (camera capture, compressed to ~1600 px, private bucket, signed URLs; PM/Admin delete), remarks, **change history** (PM/Admin) |
| | Site Engineer, Contractor | See own activities; **Update** actual dates & % complete; add remarks |
| **Vendors** (`/vendors`) | PM, Admin | Add/edit/delete vendors (trade, contact, contract value ₹, terms) |
| **Site view** (`/site`) | Everyone | "My activities": current + next 14 days with big **Update / Photo / Remark** buttons |
| **Site diary** (`/diary`) | Site Engineer (own), PM, Admin write · Contractor views | One entry per day: weather (+ note), workforce by trade/vendor (copy previous day), equipment on site, visitors, work executed (**"Fill from the day's updates"** pulls that day's activity progress and remarks), photos; draft → submit. Chronological feed with date range, **missing-day flags**, workforce trend, CSV export |
| **Change orders** (`/change-orders`) | PM, Admin raise/edit · **PM approves/rejects/implements** · Contractor requests (own) | Addition/omission, reason, phase/activity/vendor, cost (₹ or priced from BOQ lines), schedule impact; schedule lines (with "activity + everything after it"); lifecycle Draft → Submitted → Approved/Rejected → **Implemented** (one transaction: shifts the current plan, updates/creates BOQ items; baseline untouched). Log with cumulative cost & days to date; CSV export |
| **Budget & BOQ** (`/budget`) | PM, Admin manage BOQ · **PM approves invoices** · Site Engineer & Contractor (own) submit invoices · SE views all, Contractor own trade | **Budget vs actual** at project, phase and trade level (budget, spent, utilisation bar, variance %), filter by phase + invoice date range, **export summary** (FR-2.7), alert list. **BOQ**: lines mapped to phase/activity/trade with baseline qty × rate, current budget after change orders, executed qty (work done), spent, utilisation, cost variance; add/edit/delete, **import from CSV** (template + checked preview), export. **Invoices**: bill against a BOQ line or work order, GST helper, approve/reject with note, record part/full payments, history, export. Alerts: over budget always; ≥ threshold (project setting, default 90%) while work is still running; PM gets a notification |
| **Payment Schedule** (`/payments`) | PM, Admin manage · **PM approves** · Contractor views own | **Work orders** (vendor contract value, retention, dates, activities covered). **Milestones** linked to a phase or activity (% of contract or amount) — **become Due automatically** when the work completes (also if added after completion), live trigger %, projected due date, Approve (ahead of trigger needs a reason), Pay (late payments >15 days need a reason) — both kept for audit (FR-14.5). **Upcoming payments**: monthly cash-flow from the current schedule (3/6/12 months) + export. **Vendor balances**: contract, invoiced, approved, paid, outstanding. **Payments made** log + export |
| **Where that data shows up** | | Dashboard: budget-utilised KPI, pending approvals (invoices + due milestones + change orders), payments card (cash this month/next, items to approve/pay, budget alerts); Vendors: payment status per vendor; Activity details: its BOQ lines and the payments that fall due when it completes; Site home: "Submit invoice" · Dashboard: diary card (today, missed days, 14-day workforce) + change-order card (cost/days to date, waiting) + pending-approvals KPI · Activity details: change orders affecting the activity · Gantt/Activities: shifted plan vs kept baseline · Site home: diary status and quick links |
| **Offline** | Everyone | Progress updates, remarks and photos made without signal are saved on the device (IndexedDB), shown immediately, and sent in order when the connection returns; header pill shows waiting/failed items |
| **Dashboard** | PM, Admin | Live overall %, days behind/ahead, phase progress, critical delays; data tools |
| **Data tools** (Dashboard / Admin) | PM, Admin | Download backup · Restore backup · Load demo data · Clear all data · recent changes (audit) |

Rules enforced on every save: PRD §6 permissions (site roles can only change actual dates and % on
their own activities), validation (dates, 0–100 %), soft predecessor warnings (never block),
baseline dates kept when plans change, 100 % ⇔ completed with an actual end date, audit entry per change.

Data lives in Supabase and is shared by everyone on the project, filtered by role.

## 9c. Setting up a new project — what to add first (plain-language guide)

Some things in SiteWatch point to other things by **name**: the schedule names the contractor,
and the BOQ names the activity. So the thing being pointed to has to exist first. Follow this
order and nothing gets rejected.

Only two things can be uploaded in bulk from a spreadsheet (CSV file): the **Schedule** and the
**BOQ**. Everything else is typed in.

| Step | What to do | Where | Why it comes here |
|---|---|---|---|
| **1** | **Create the project** — name, location, dates | Project switcher (top bar) → *New project* | Everything else lives inside a project. |
| **2** | **Add your contractors / vendors**, one by one | **Vendors** → *Add vendor* | The schedule file can say which contractor does each job, but only if that contractor is already in SiteWatch. Work orders and payments need them too. |
| **3** | **Add your team** — site engineers, contractors, admins (email, WhatsApp number, role) | **Users & Audit** → *People on this project* | They get an invite email with a sign-in link. A contractor must be linked to their company from step 2. (Can also be done later.) |
| **4** | **Upload the Schedule** (`sitewatch-programme.csv`) | **Activities** → *Import CSV* | Creates all the floors/phases and activities in one go. Everything money-related hangs off these activities. |
| **5** | **Upload the BOQ** (`sitewatch-boq-template.csv`) | **Budget & BOQ** → *Import CSV* | Every BOQ line must belong to an activity from step 4. Only the activity and the rate (or lump-sum amount) are required. |
| **6** | **Add work orders** — one per contractor agreement (value, retention, which activities it covers) | **Payment Schedule** → *+ Work order* | Needs the contractor (step 2) and the activities (step 4). |
| **7** | **Add payment milestones** — e.g. "30% when the first floor slab is done" | **Payment Schedule** → *+ Milestone* | Linked to a work order (step 6) and an activity. It turns **Due** by itself when that activity reaches 100%. |

**After setup** it's day-to-day work: update activity progress and photos, fill the site diary,
submit and approve invoices against BOQ lines, and raise change orders when something changes.

**Before you upload — check your files**
- Download the template from the *Import CSV* window and keep its column names.
- Dates as `2026-07-01` (or `01-07-2026` / `1-Jul-26`).
- In the BOQ file, activity names must be spelled exactly as in the schedule (capital/small letters don't matter).
- Every upload shows a **preview** first: rows with a problem are listed with the reason, and nothing is saved until you confirm.

**If something went in the wrong order**
- *BOQ rows rejected with "activity isn't in the Schedule"* → upload the schedule (or add the missing activity), then upload the same BOQ file again.
- *Contractor not linked on an activity* (warning in the preview) → add the vendor, then open the activity and choose the contractor.
- Uploading the same file twice is safe: existing activities (same phase + name) and existing BOQ codes are skipped.


## 9d. How "days late" (slip) is worked out

The **Slip** figures on the Activities list (e.g. **+105d**), the *Finish vs current plan / vs baseline* boxes
in an activity's panel, and the *Critical delays* report all compare a **projected finish** with the
**planned finish** (or the **baseline finish** for the baseline figure):

> days late = projected finish − planned finish  (negative = early)

The projected finish depends on where the activity stands:

| Situation | Projected finish |
|---|---|
| **Finished** (actual end entered) | the actual end date |
| **Not started**, planned start still ahead | the planned end |
| **Not started**, planned start already passed | today + its planned duration |
| **Started but still 0 %** | the later of: planned end, actual start + planned duration, today |
| **In progress** | today + the days the remaining % will take **at the pace achieved so far** |

**Worked example** — *Basement sides filling*: planned 12–18 Sep 2026; actual start 12 Sep; 80 % complete; today 9 Dec.

1. 12 Sep → 9 Dec = **89 days** (counting both days); 80 % ÷ 89 days ≈ **0.9 % a day**.
2. Remaining 20 % ÷ 0.9 % a day ≈ **23 days** → projected finish **1 Jan 2027**.
3. 1 Jan 2027 − 18 Sep 2026 = **105 days late**.

**Hover over (or tap) any slip figure** to see this working for that activity.

**To correct it:**
- Work actually finished → enter the **Actual finish** date (status box in the panel, or Edit). The projection is replaced by the real date.
- Still in progress → keep **% complete** current; the projection moves with it.
- The plan itself changed → change the **Planned end**. *vs current plan* uses the new date; *vs baseline* keeps the original, so the total slippage is still visible.
- Work paused → mark **On hold**; it's left out of delay alerts and the Critical delays report.

## 10. Database (Supabase Postgres) — live and connected

**Live project:** `sitewatch` · ref `keenvgpzotmaegmxafcc` · region Mumbai (ap-south-1) · Free plan · Postgres 17.
Applied: 3 migrations in `supabase/migrations/` + demo data `supabase/seed.sql` (idempotent).
Supabase security advisor: **0 issues**. Vercel env vars `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set (see `.env.example`).

Migration: `supabase/migrations/20261129120000_initial_schema.sql` · Tests: `supabase/tests/rls_tests.sh` (35 role-by-role checks, all passing on Postgres 16).

| Area | Tables |
|---|---|
| People & access | `profiles`, `projects`, `project_members` (role + vendor for contractors) |
| Schedule | `phases`, `activities` (baseline / planned / actual), `activity_remarks`, `attachments` |
| Vendors & money | `vendors` (company-wide), `work_orders`, `work_order_activities`, `vendor_ratings`, `boq_items`, `invoices`, `payment_milestones`, `payments` |
| Materials | `materials`, `project_materials` (reorder level), `material_indents`, `material_movements` (stock ledger) |
| Site | `site_diary_entries`, `diary_labour`, `equipment`, `equipment_usage` |
| Scope changes | `change_orders`, `change_order_boq_lines`, `change_order_schedule_lines` |
| Records | `documents`, `document_versions`, `permits`, `dlp_terms`, `warranty_items` |
| System | `notifications`, `notification_recipients`, `audit_log` |
| Views | `phase_progress`, `material_stock`, `boq_actuals`, `vendor_balances` |

Enforced in the database (not just the app): PRD §6 visibility via Row Level Security; site roles may only change
actual dates/progress on their own activities; baselines immutable (change orders only); approvals PM-only;
milestones auto-flip to **Due** when their activity/phase completes (+ PM notification); document re-uploads
auto-version; every insert/update/delete written to `audit_log`; private `project-files` storage bucket scoped by project.

## 11. Role-based access (how it works)

The PRD §6 matrix lives in **`src/domain/permissions.ts`** — the single source of truth.

| Role | Lands on | Sees (web) | Can update |
|---|---|---|---|
| **Founder's Office / PM** | `/dashboard` | Everything except User Management | Full on all modules; **only role that approves** (budget/invoices, indents, change orders, payments) |
| **Admin** | `/dashboard` | Everything incl. Users & Audit | Full record access everywhere; manages users; does not approve |
| **Site Engineer** | `/site` | Activities, Gantt, Diary, Budget (view), Vendors (assigned), Materials, Equipment, Warranty, Documents, Reports (own DPR) | Own activities, own diary entries, indents, material receipts, equipment usage, warranty items |
| **Contractor** | `/site` | Own activities, Diary (view), own trade's budget, own vendor record, Materials, Change Orders (own), own payments, own warranty items, own documents, own DPR | Own activities, indents, change-order requests, responses to own warranty items |

Building blocks:
- `can(role, module, action)` / `canOnRecord(…, isOwn)` — scope is `all` or `own`.
- `<RequireAccess module>` — page guard (shows "No access" instead of the page).
- `<Can module action isOwn>` — show/hide a button or form.
- `usePermissions()` — hook bound to the current user.
- Sidebar is filtered per role; switching user jumps to that role's home page.
- `/admin` renders the live matrix, generated from the policy.

## 12. Decision log

| Date | Decision | Reason |
|---|---|---|
| 19-Nov-26 | Product named **SiteWatch** | Owner decision |
| 19-Nov-26 | Next.js + Tailwind + shadcn/ui; browser storage for now; Vercel hosting | Owner decision |
| 19-Nov-26 | IndexedDB (Dexie) for project data; `localStorage` only for session prefs (`sitewatch.session`) | 5 MB `localStorage` cap; photos/PDFs need blob storage |
| 19-Nov-26 | Two surfaces in one app: `(dashboard)` route group with sidebar, `(site)` route group mobile-first | PRD §2.1 — PM web vs site mobile |
| 19-Nov-26 | Modules not yet built resolve through one `[module]` placeholder route driven by `src/lib/nav.ts`; real modules add static folders that take precedence | Whole navigation is clickable from day 1 without dead links |
| 19-Nov-26 | Theme: neutral base + safety-orange primary, light/dark via `next-themes` | Construction context; readable outdoors |
| 19-Nov-26 | Temporary demo users/projects in `src/lib/demo-identities.ts` (role switcher instead of login) | Replaced by seeded data in T4 and RBAC in T5 |
| 19-Nov-26 | `button` has a `touch` size (h-12) for site screens | NFR-7 large touch targets |
| 19-Nov-26 | TypeScript `strict` + `noUncheckedIndexedAccess` | Catch missing-data bugs early |
| 19-Nov-26 | Permissions as actions × scope (`view/create/edit/delete/approve/request/log/respond` × `all/own`) | Expresses every PRD §6 cell exactly (e.g. "Raise indent, log receipt") |
| 19-Nov-26 | **Approvals are PM-only**; Admin "Full" excludes approve | PRD §2.2 — PM "approves indents and payments"; Admin configures. *Open question Q8* |
| 19-Nov-26 | PM can maintain the material master (create/edit) as well as approve | FR-3.1 lists Admin and PM |
| 19-Nov-26 | Role-dependent UI renders only after hydration (skeleton first) | Server HTML can't know the browser-stored user; avoids flashing the wrong menu |
| 19-Nov-26 | **zustand + hand-written IndexedDB adapter instead of Dexie** for now | No package downloads in the dev environment; zero new dependencies; same storage (IndexedDB). Dexie can replace it behind `src/data/` later |
| 19-Nov-26 | All writes go through pure functions in `src/data/ops.ts` (permission check → validate → normalise → audit) | One tested path; identical rules can run on a server later |
| 19-Nov-26 | Site roles editing "own activities" may change only actual start/end and % (FR-1.4) | Plans, vendors and names stay under PM control |
| 19-Nov-26 | Native `<select>` and `<input type="date">` in forms | Fastest, most familiar controls on phones (NFR-7); no extra dependencies |
| 29-Nov-26 | **Supabase Postgres (Mumbai) + Drizzle + Next.js server actions on Vercel bom1** | Relational data, RLS, auth, storage in one service; India data residency |
| 29-Nov-26 | Stock as a movement ledger; money in paise; composite FKs keep rows inside one project | Auditable stock, exact money, no cross-project leaks |
| 29-Nov-26 | Contractors may submit invoices; contractors *request* change orders, PM approves | Resolves PRD gaps between FR-2.3/FR-12.1 and §6 |
| 10-Dec-26 | **"Link to payment schedule" in an activity's ⋯ menu** (Activities page; for those who can create payment milestones). Opens the same Add payment milestone form, preset to *An activity is complete* + that activity and a label "On completion of …"; the person enters the amount / % and picks the work order (pre-selected: the one covering the activity, else the vendor's, else the only one). No work orders yet → a pointer to create one first | Payments are agreed per activity; linking from the activity is the natural place |
| 09-Dec-26 | **Fix: imported activities missing from payment pickers.** The milestone "Activity" list showed only activities in the work order or assigned to its vendor, and the work-order "Activities covered" list only the vendor's — so activities imported without a vendor never appeared. Now the milestone list shows the work order's activities first, then every other activity grouped by phase; the work-order list also shows activities with no vendor yet (marked) | CSV imports usually carry no vendor |
| 09-Dec-26 | **Slip explained on hover / tap** — every "days late / early" figure (Activities list Slip & vs-baseline columns, the panel's variance boxes, Critical delays report, Gantt bar tooltip) shows the working: start, % done, pace per day, remaining days, projected finish vs planned/baseline finish, and what to change. Same formula as the number (`explainSlip` beside `projectedEnd`). README §9d documents it with a worked example | "Where did 105 days come from?" shouldn't need asking |
| 09-Dec-26 | **Reports** (`/reports`): **DPR** for any day — diary (weather, workforce, equipment, visitors, work executed), activities updated, remarks/issues, critical delays and photos — Print / Save as PDF, WhatsApp, Email; **Critical delays** with an adjustable threshold (default from project settings); **Floor × trade** % matrix; **Labour trend** (daily headcount from submitted diaries vs activities in progress, flags < 3 workers per activity); **Budget summary** by phase with an optional date range. Every report prints to PDF (clean print window) and exports to Excel (CSV); "Schedule (Excel)" in the header. Site Engineers and contractors see the DPR only | FR-2.7, FR-5.2, FR-6.2–6.5 |
| 09-Dec-26 | **Permits & documents** (`/documents`): **Permit register** — type (with common Indian permits suggested), authority, ref, applied / approved / valid-until, status, per-permit reminder lead time, scanned certificate stored as a versioned document; rows show "N days left" / "Expired N days ago" and sort expired → expiring → pending. **Document archive** — upload with type, vendor tag, description, tags; search across title, tags, vendor and file names; filters; version history with open / download; "Upload new version" keeps every earlier one. DB: document files readable only by those who can see the document (contractors: own vendor's), only PM/Admin upload into `documents/`; validity can't precede approval; nightly `app.permit_reminders()` (pg_cron 06:00 IST) marks expired permits and creates `permit_expiry` notifications for PM/Admin within the lead time (deduplicated). 19 new checks (144 total) | FR-9.2, FR-13.1–13.5 |
| 08-Dec-26 | **Actual start / finish in the quick update** — the panel's status box also takes the actual dates: start for In progress / On hold / Completed, finish for Completed. Choosing Completed pre-fills the planned dates when they're already past (not today), so back-dated completions aren't stamped with today; dates can't be in the future or finish before start | Marking old work complete was recording today's date as the actual dates |
| 08-Dec-26 | **Activity panel reorganised** — Overview now has **Post an update** (text box + Take photo / Upload + remark type, one Post) and the **History** list at the bottom; the History tab is gone and the separate "Add remark" box isn't needed. **Photos** tab: just the pictures with date & time. **Remarks** tab: just the text with date & time | Everything about an activity without switching boxes or tabs |
| 08-Dec-26 | **Quick status / % update in the activity panel** — Status (Not started / In progress / On hold / Completed), % complete with 25/50/75/100 shortcuts, and Save, right under the title for anyone who can update the activity. The two stay consistent (Completed ⇔ 100 %; Not started = 0 % and clears the start; lowering from Completed reopens). Edit is still there for dates, vendor etc. | Updating progress is the most frequent site action — one tap, not a dialog |
| 08-Dec-26 | **Advance payment milestones** — "Becomes due when" gains **Advance — due straight away (not linked to work)**. No phase/activity: due the moment it's added, so it can be approved (no "ahead of trigger" reason needed) and paid at once. DB: check relaxed to "at most one trigger"; `milestone_trigger_done(null, null)` = true. 4 new checks (125 total) | Mobilisation / signing advances aren't tied to any work |
| 08-Dec-26 | **Vendors belong to one project.** Bug: vendors were one company-wide list, so deactivating (or editing) a vendor on one project changed it on every project, and any project's PM saw all vendors. Now `vendors.project_id` (required); names unique per project; existing vendors moved to the project(s) that use them — a vendor used on several projects was copied per project and that project's records re-pointed; a trigger stops any record pointing at another project's vendor; RLS: the project's PM/Admin manage, contractors see their own, SEs the vendors on their activities. Vendors page: "Show deactivated vendors" → **Reactivate**. 6 new checks (121 total) | Each project has its own contracts, terms and contractor list |
| 07-Dec-26 | **BOQ: only Activity and Rate are required** (form and CSV import). Empty quantity = lump sum (qty 1, unit `LS`, rate = total); description, phase and trade default to the activity's; code auto-numbers `B-###`. Import rejects rows whose activity isn't in the Schedule. Template gained a lump-sum example row | Many contracts are lump-sum; every cost should sit against a Schedule activity |
| 05-Dec-26 | **Delete diary draft** — "Delete draft" in the diary editor (drafts only), with a confirm. `delete_diary_draft(p_diary)` (security definer): author SE or PM/Admin, refuses submitted entries, removes workforce lines (cascade) and photo rows, returns file paths that the app removes from Storage. 4 new checks (115 total) | Wrong-day or abandoned drafts must be removable; submitted diaries stay a permanent record |
| 05-Dec-26 | **"Fill from the day's updates" also brings in photos** — progress photos on activities and remarks uploaded or taken that day (IST) are copied into the diary entry (a new entry is saved as a draft first). Each photo is copied once (`<project>/diary/<entry>/from-<attachment id>.<ext>`), so pressing Fill again skips ones already there, and removing it from the diary doesn't touch the activity's photo | The diary should be the full record of the day without re-uploading |
| 05-Dec-26 | **Fix: progress stuck at 100 % / Completed.** Root cause: an *Actual end* date stayed filled when % complete was lowered, and the rule "actual end ⇒ 100 % + completed" (app and DB) put it straight back. Now lowering % below 100 clears the actual end (in the form as you type, in the store, and in the DB trigger), reopening goes to In progress (or Not started at 0 % with no start), and actual start/end can't be in the future (the "Digging" row had a future actual end) | % complete must be what the user entered |
| 05-Dec-26 | **Remove diary photos** — a ✕ on each photo while the entry is open for editing (draft, or editing after submission), with a confirm. Allowed for everyone who can edit the diary: the entry's author (Site Engineer) and PM / Admin. DB: `attachments_delete_diary` + storage policy for `<project>/diary/<entry>/…` (author only; PM/Admin via the existing manager policies). 6 new checks (107 total) | Wrong / duplicate photos must be fixable without asking the PM |
| 05-Dec-26 | **Photos: "Take photo" + "Upload"** (site diary and activity photos). Phones/tablets: Take photo opens the camera app (`capture="environment"`), Upload opens the gallery (previously `capture` on a single button forced the camera on phones and did nothing on computers). Computers: Take photo opens a live in-browser camera (getUserMedia) with Capture and Switch camera; blocked/missing camera shows a clear message and "Upload instead" | Site engineers need to shoot photos directly; laptop users at the site office too |
| 04-Dec-26 | **RCA — invite emails/WhatsApp not reaching people.** (1) Email sending was only wired to the function's own `SMTP_*` secrets, which were never set; the SMTP details were entered in Auth → SMTP Settings, which the function didn't use → every invite was "link only". (2) Rohan was removed and re-added: his account already existed (made by the first invite), so the app treated him as an existing user, added him directly and called no invite at all — no email, no link, no WhatsApp button, and the pending-invite record had been deleted with the removal. **Fix:** every add now goes through `invite-member`; anyone who has never signed in gets an invitation emailed via Supabase Auth's "Invite user" template (custom subject/body, link to `/auth/confirm`) through the Auth SMTP, plus a separate magic link for WhatsApp; people who already use SiteWatch are added straight away (status "active"). Pending invite rebuilt for Rohan | Invitations must work with the SMTP already configured, and re-adding must re-invite |
| 04-Dec-26 | **Phone (WhatsApp)** when adding people (and in the row editor). Stored on the profile in E.164 (a bare 10-digit Indian mobile gets +91). The invite result offers **WhatsApp +91 …** that opens a chat with that number and the invite message + sign-in link pre-filled (wa.me click-to-chat; you press Send). Admins set others' numbers through `set_member_phone` (project-scoped, Admin-only) | Most site staff and contractors are reached on WhatsApp first |
| 04-Dec-26 | **Invitations**: adding an email that has never signed in calls the `invite-member` Edge Function (service role, Admin-only check). It creates the account, adds the membership, records `project_invites`, and emails "*<inviter> invited you to <project>*" with a one-time **Accept & sign in** link to `/auth/confirm` (token-hash flow → session cookie). Email goes out over SMTP once the `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` function secrets are set (Google Workspace app password); until then the Admin gets the link with Copy / WhatsApp / mail-app buttons. Pending invites show "Invited · not signed in yet" with **Re-send**; first sign-in marks them accepted; removing the member withdraws the invite | FR-8.2: people shouldn't have to sign up before being added |
| 04-Dec-26 | **Edit people's roles** in Users & Audit (pencil on each row; Admin only, not your own row). The change reaches the person's open app immediately (Supabase Realtime on `project_members`, 2-minute poll + on-focus fallback): menus, pages and rights switch, and they see a notice with a link to their new home page. Database keeps ≥ 1 PM per project and clears the vendor link for non-contractors | FR-8.2; access changes must take effect without asking people to sign out |
| 01-Dec-26 | Production address changed to **sitewatch-hq.vercel.app** (old `…-foxsense` domain removed; `sitewatch.vercel.app` and `sitewatch-app.vercel.app` were taken). Supabase Site URL + redirect URL updated to match | Owner asked to drop the company name from the URL |
| 30-Nov-26 | **Demo data removed from the live database** at the owner's request; a platform admin with no projects now gets a **Create project** screen (and "New project" in the project switcher); project details & thresholds editable in Users & Audit. `supabase/seed.sql` stays in the repo for local/dev databases only | Real data is entered/imported by the team from here on |
| 30-Nov-26 | Invoice/milestone "paid" status only ever comes from a recorded payment (database trigger); overpayment and wrong-vendor payments are rejected | Money states can't drift from the payment ledger |
| 30-Nov-26 | Budget counts approved invoices excl. tax; vendor balances include tax | Budget compares like with like (BOQ rates are ex-GST); balances match what is actually paid |
| 30-Nov-26 | Site Engineers may submit invoices (PRD FR-2.3) — added "request" on Budget for SE and Contractor (own) | §6 matrix said "view only"; FR-2.3 explicitly has site submitting bills |
| 30-Nov-26 | Diary & change orders complete; implement is a single database function (`implement_change_order`) run with the PM's rights | All-or-nothing plan/BOQ update; impossible to half-apply or bypass PM-only rules |
| 30-Nov-26 | A diary draft still counts as a missing day until submitted; today is never flagged | FR-10.5 follow-up is about the day's record actually being filed |
| 30-Nov-26 | Decided change orders (approved/rejected/implemented) and their lines are frozen by triggers | Change-order log stays a true record (FR-12.5) |
| 30-Nov-26 | Schedule module complete: Gantt, detail panel, photos, CSV import/export, offline outbox | FR-1.5–1.10, FR-6.5, FR-9.1/9.3, NFR-1 |
| 30-Nov-26 | CSV (UTF-8 with BOM) rather than .xlsx for import/export | Opens directly in Excel/Sheets, no extra dependency; .xlsx upload asks to "Save as CSV" |
| 30-Nov-26 | Offline writes use client-generated ids and are replayed idempotently | A retry after a dropped connection never duplicates a remark or photo |
| 23-Nov-26 | Production domain `sitewatch-hq.vercel.app`; Vercel Authentication limited to previews | Public, memorable link for the site team; test builds stay private |
| 19-Nov-26 | Demo "today" for seeded actuals is 19-Nov-26; delays are computed against the real current date | Demo data stays realistic as time passes |
