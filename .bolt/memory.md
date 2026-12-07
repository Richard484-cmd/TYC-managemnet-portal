# Project memory

## Product intent & audience

- Production-grade Next.js church/organization website with About page (hero video) and member accounts
- Auth features: optional phone number at signup, email verification before full access, password policy, lockout, and full RBAC — indicating a community needing tiered permissions for staff and ministries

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
  - Lockout: failed logins tracked in a database table; 5 failures within 15 minutes locks the email for 15 minutes, enforced server-side (DB-level) to prevent bypass
  - RBAC role ladder: Visitor → Member → Ministry Leader / Department Leader / Group Leader → Pastoral Staff → Admin → Super Admin; staff roles granted only by admins via admin screens; admins see admin dashboard, others member dashboard; role labels updated app-wide
- Video cropping fixed via CSS `object-position` (non-destructive) rather than re-encoding

## Open questions & assumptions

- Whether bottom cropping of the About hero video cuts off important content — pending user confirmation on live page
- Whether other pages have similar portrait video sections needing the same fix
- Exact source video dimensions unknown; fix assumes portrait orientation
- Whether missing Supabase env vars at build time affect homepage content in the preview — awaiting user report
- Permission granularity per role (what each role can access beyond dashboard routing) not yet fully defined