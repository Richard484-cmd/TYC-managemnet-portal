# Project memory

## Product intent & audience

- Production-grade Next.js church/organization website with About page (hero video), member accounts, and member portal
- Community needing tiered permissions for staff and ministries; Super Admin has a dashboard with an Audit Logs page and a side menu
- `profiles` table (id, email, full_name, updated_at) linked to auth users, with self-service profile editing live

## Brand personality & voice

- Professional, detail-oriented; values polished media presentation and security rigor
- Explains fixes and rationale clearly to non-technical stakeholders

## Visual design & UX direction

- Hero video sections use portrait-oriented video content
- For portrait videos with people, use `object-position: center top` to prevent head cropping
- Subtle CSS filters (slight contrast/saturation/brightness) enhance video clarity without over-processing
- Stack: Tailwind CSS, shadcn/ui, Lucide React icons; no extra UI/icon packages unless requested
- Member portal nav uses an icon mapping; roles displayed as badges on profile surfaces

## Decisions, constraints & rationale

- Next.js App Router; components using hooks must include `"use client"` directive
- Avoid hydration attribute warnings (server/client `class`/`style` mismatch)
- Auth architecture (Supabase-backed): missing public env vars at build time cause "Supabase URL and Key required" warnings — pre-existing, unrelated to feature work
- Auth flows:
  - Signup stores optional phone; self-registered users get **Visitor** role
  - Email verification gate: unverified sign-ins are signed out to a "Verify Your Email" page (with resend); dashboards refuse unverified users
  - Password policy: min 8 characters, enforced on sign-up
  - Lockout: 5 failed logins within 15 minutes locks email for 15 minutes, enforced server-side (DB-level)
  - RBAC ladder: Visitor → Member → Ministry/Department/Group Leader → Pastoral Staff → Admin → Super Admin; staff roles granted only via admin screens; admins see admin dashboard, others member dashboard
- Profiles design:
  - `profiles` table: id (FK auth.users, cascade delete), email, full_name, updated_at (auto-refresh); signup trigger creates rows; RLS owner-scoped only; backfill migration applied
- Profile settings page (member portal, "Profile" link next to Giving): edit full name; email change requires confirmation link to the new address before it takes effect; roles shown as badges
- Permission overrides (per-user grant/deny):
  - 39 permission keys exist
  - Original `user_permissions` table allowed self-insert of overrides (self-elevation hole) — closed by removing direct client writes (RLS blocks clients entirely)
  - All override reads/writes go through guarded server-side functions that verify Super Admin on every call; includes reading other users' overrides (which RLS alone blocked)
  - Every save/remove writes an audit log entry with actor, permission, and previous state; visible on Audit Logs page
  - UI: "Permission Overrides" link in Super Admin side menu → account search → "Manage" → grant/deny permissions; effect is immediate

## Open questions & assumptions

- Whether bottom cropping of the About hero video cuts off important content — pending user confirmation
- Whether other pages have similar portrait video sections needing the same fix
- Exact source video dimensions unknown; fix assumes portrait orientation
- Permission Overrides screen is build-verified but not user-tested yet — verify account list, permission dropdown population, and a grant + deny flow on first use
- Whether email-change confirmation should also be reflected/refreshed elsewhere in the app