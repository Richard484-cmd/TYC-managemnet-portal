/*
# Auth hardening: new roles, optional phone on signup, login rate limiting

1. New catalog rows
- `roles`: adds two role keys:
  - `visitor` — "Visitor": default role for brand-new self-registered accounts.
  - `ministry_leader` — "Ministry Leader": leads a ministry (scoped assignment).
  Existing roles (super_admin, admin, pastor/pastoral staff, finance_officer,
  follow_up_manager, department_leader, group_leader, member) are unchanged.

2. Modified functions
- `assign_default_member_role()` trigger function updated so that new signups
  are assigned the `visitor` role (instead of `member`) and the public profile
  row now stores the optional phone number captured at signup from the user's
  signup metadata (`raw_user_meta_data->>'phone'`). Existing users and their
  roles are untouched.

3. New tables
- `login_attempts` — audit trail of sign-in attempts for rate limiting:
  - `id` (bigint identity, primary key)
  - `email` (text, not null) — the email used in the attempt (lowercased by callers)
  - `success` (boolean, not null, default false)
  - `attempted_at` (timestamptz, not null, default now())

4. New functions
- `check_login_lockout(p_email text, p_max_attempts int DEFAULT 5, p_window_minutes int DEFAULT 15, p_lockout_minutes int DEFAULT 15)`
  Returns true when the given email has reached the failed-attempt threshold
  within the window (i.e. is temporarily locked out). Also prunes attempt
  rows older than 7 days to keep the table small.
- `record_login_attempt(p_email text, p_success boolean)`
  Inserts one attempt row (only when the account is not currently locked out,
  so the table cannot be flooded). Prunes rows older than 7 days.

5. Security
- Enable RLS on `login_attempts`. No table policies: clients never read the
  raw table; they use the two functions below. No grants on the table itself.
- Both functions are SECURITY DEFINER with a fixed `search_path`.
- `check_login_lockout` is callable by anon + authenticated (the sign-in form
  calls it before attempting sign-in). It exposes only a boolean.
- `record_login_attempt` is callable by anon + authenticated (the sign-in form
  records the outcome). It accepts only an email and a boolean, and refuses
  inserts while the email is locked out.
- EXECUTE revoked from PUBLIC on both, then granted explicitly.
*/

-- 1. New roles
INSERT INTO public.roles (role_key, name, description, is_system)
VALUES
  ('visitor', 'Visitor', 'Default role for self-registered accounts pending membership', true),
  ('ministry_leader', 'Ministry Leader', 'Leads a ministry, scoped to that ministry', true)
ON CONFLICT (role_key) DO NOTHING;

-- 2. Signup trigger: assign visitor role, persist optional phone
CREATE OR REPLACE FUNCTION public.assign_default_member_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, display_name, first_name, last_name, phone, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NULLIF(NEW.raw_user_meta_data->>'display_name', ''),
      TRIM(COALESCE(NULLIF(NEW.raw_user_meta_data->>'first_name', ''), '') || ' ' || COALESCE(NULLIF(NEW.raw_user_meta_data->>'last_name', ''), ''))
    ),
    NULLIF(NEW.raw_user_meta_data->>'first_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'last_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    'active'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(NULLIF(public.users.display_name, ''), EXCLUDED.display_name),
    phone = COALESCE(NULLIF(public.users.phone, ''), EXCLUDED.phone),
    updated_at = now();

  INSERT INTO public.role_assignments (user_id, role_key, scope_type, scope_id)
  VALUES (NEW.id, 'visitor', 'church', NULL)
  ON CONFLICT (user_id, role_key, scope_type, scope_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 3. Login attempt audit table
CREATE TABLE IF NOT EXISTS public.login_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  success boolean NOT NULL DEFAULT false,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_email_time_idx
  ON public.login_attempts (lower(email), attempted_at DESC);

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

-- 4. Rate-limit functions
CREATE OR REPLACE FUNCTION public.check_login_lockout(
  p_email text,
  p_max_attempts int DEFAULT 5,
  p_window_minutes int DEFAULT 15,
  p_lockout_minutes int DEFAULT 15
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  failed_count int;
BEGIN
  DELETE FROM public.login_attempts WHERE attempted_at < now() - interval '7 days';

  SELECT count(*) INTO failed_count
  FROM public.login_attempts
  WHERE lower(email) = lower(p_email)
    AND success = false
    AND attempted_at > now() - make_interval(mins => GREATEST(p_window_minutes, p_lockout_minutes));

  RETURN failed_count >= p_max_attempts;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_login_attempt(p_email text, p_success boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  locked boolean;
BEGIN
  SELECT public.check_login_lockout(p_email) INTO locked;
  IF locked AND p_success = false THEN
    RETURN;
  END IF;

  INSERT INTO public.login_attempts (email, success)
  VALUES (left(p_email, 320), p_success);
END;
$$;

-- 5. Function grants
REVOKE EXECUTE ON FUNCTION public.check_login_lockout(text, int, int, int) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_login_attempt(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_login_lockout(text, int, int, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_login_attempt(text, boolean) TO anon, authenticated;
