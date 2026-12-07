# Project memory

## Product intent & audience

- Production-grade Next.js church/organization website with About page (hero video) and member accounts
- Auth features: optional phone number at signup, email verification before full access, password policy, lockout, and full RBAC — indicating a community needing tiered permissions for staff and ministries
- Now includes a `profiles` table (id, email, full_name, updated_at) linked to auth users, with auto-created profile rows and self-service profile data — groundwork for member profile/settings surfaces

## Brand personality & voice

- Professional, detail-oriented; values polished media presentation
- Explains fixes and rationale clearly to non-technical stakeholders

## Visual design & UX direction

- Hero video sections use portrait-oriented video content
- For portrait videos with people, use `object-position: center top` to prevent head cropping
- Subtle CSS filters (slight contrast/saturation/brightness) enhance video clarity without over-processing
- Stack: Tailwind CSS, shadcn/ui, Lucide React icons; no extra UI/icon packages unless requested

## Decisions, constraints & rationale

- Next.js App Router; components using hooks must include `"use client"` directive
- Avoid hydration attribute warnings (server/client `class`/`style` mismatch)
- Auth architecture (Supabase-backed): public env vars missing at build time cause "Supabase URL and Key required" errors on build-time data reads — unrelated to auth work, unconfirmed impact on homepage preview
- Auth flows implemented:
  - Signup stores optional phone; new self-registered users get **Visitor** role
  - Email verification gate: unverified sign-ins are signed out and sent to a "Verify Your Email" page (with resend); dashboards refuse unverified users
  - Password policy: minimum 8 characters, enforced with messaging on sign-up
  - Lockout: failed logins tracked in a database table; 5 failures within 15 minutes locks the email for 15 minutes, enforced server-side (DB-level)
  - RBAC role ladder: Visitor → Member → Ministry Leader / Department Leader / Group Leader → Pastoral Staff → Admin → Super Admin; staff roles granted only via admin screens; admins see admin dashboard, others member dashboard
- Video cropping fixed via CSS `object-position` (non-destructive) rather than re-encoding
- Profiles database design (applied via migration):
  - `profiles` table: id (FK to auth.users, cascade delete), email, full_name, updated_at (auto-refreshes on update)
  - Signup trigger creates a profile row on new user registration; full_name from raw_user_meta_data, falling back to email prefix if blank
  - RLS enabled with owner-scoped policies only: authenticated users can read/update their own row; anonymous users have no access
  - Trigger affects only new signups; existing accounts were not backfilled

## Open questions & assumptions

- Whether bottom cropping of the About hero video cuts off important content — pending user confirmation on live page
- Whether other pages have similar portrait video sections needing the same fix
- Exact source video dimensions unknown; fix assumes portrait orientation
- Whether missing Supabase env vars at build time affect homepage content in the preview — awaiting user report
- Permission granularity per role (beyond dashboard routing) not yet fully defined
- Existing users have no profile rows (trigger is new-signup only); whether to backfill profiles for current accounts is unresolved
- Whether a member-facing profile view/edit page should be built to surface the profiles data (offered, not yet requested)