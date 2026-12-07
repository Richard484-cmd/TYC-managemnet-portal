# Project memory

## Product intent & audience

- Production-grade Next.js church/organization website with About page (hero video), member accounts, and member portal
- Auth features: optional phone number at signup, email verification gate, password policy, lockout, full RBAC — a community needing tiered permissions for staff and ministries
- `profiles` table (id, email, full_name, updated_at) linked to auth users, with self-service profile editing now live

## Brand personality & voice

- Professional, detail-oriented; values polished media presentation
- Explains fixes and rationale clearly to non-technical stakeholders

## Visual design & UX direction

- Hero video sections use portrait-oriented video content
- For portrait videos with people, use `object-position: center top` to prevent head cropping
- Subtle CSS filters (slight contrast/saturation/brightness) enhance video clarity without over-processing
- Stack: Tailwind CSS, shadcn/ui, Lucide React icons; no extra UI/icon packages unless requested
- Member portal nav uses an icon mapping; roles displayed as badges for context on profile surfaces

## Decisions, constraints & rationale

- Next.js App Router; components using hooks must include `"use client"` directive
- Avoid hydration attribute warnings (server/client `class`/`style` mismatch)
- Auth architecture (Supabase-backed): missing public env vars at build time cause "Supabase URL and Key required" build warnings — pre-existing, unrelated to feature work
- Auth flows:
  - Signup stores optional phone; new self-registered users get **Visitor** role
  - Email verification gate: unverified sign-ins are signed out to a "Verify Your Email" page (with resend); dashboards refuse unverified users
  - Password policy: min 8 characters, enforced on sign-up
  - Lockout: 5 failed logins within 15 minutes locks email for 15 minutes, enforced server-side (DB-level)
  - RBAC ladder: Visitor → Member → Ministry/Department/Group Leader → Pastoral Staff → Admin → Super Admin; staff roles granted only via admin screens; admins see admin dashboard, others member dashboard
- Profiles design:
  - `profiles` table: id (FK auth.users, cascade delete), email, full_name, updated_at (auto-refresh)
  - Signup trigger creates profile row; full_name from raw_user_meta_data, fallback to email prefix
  - RLS: owner-scoped read/update only; anonymous users blocked
  - Backfill migration applied — existing accounts now have profile rows
- Profile settings page (in member portal, "Profile" link next to Giving):
  - Edit full name → saves to profile row and account display name
  - Email change requires confirmation link sent to the new address; email updates only after confirmation (prevents lockout from typos)
  - Roles shown as badges beneath the form

## Open questions & assumptions

- Whether bottom cropping of the About hero video cuts off important content — pending user confirmation on live page
- Whether other pages have similar portrait video sections needing the same fix
- Exact source video dimensions unknown; fix assumes portrait orientation
- Permission granularity per role (beyond dashboard routing) not yet fully defined
- Whether email-change confirmation should also be reflected/refreshed elsewhere in the app