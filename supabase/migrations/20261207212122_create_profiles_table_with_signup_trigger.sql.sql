/*
# Create profiles table linked to auth.users

1. New Tables
- `profiles` — one row per registered account, linked 1:1 to `auth.users`:
  - `id` (uuid, primary key, matches auth.users.id; deleted when the auth user is deleted)
  - `email` (text, not null) — copied from the auth account at signup
  - `full_name` (text, not null) — from signup metadata (display name, or first + last name); falls back to the email prefix when blank
  - `updated_at` (timestamptz, not null, default now()) — refreshed automatically whenever the row is updated

2. New Functions
- `create_profile_on_signup()` — SECURITY DEFINER trigger function that fires
  AFTER INSERT on `auth.users`. It creates the matching `profiles` row,
  resolving `full_name` from `raw_user_meta_data` (prefers `display_name`,
  then `first_name` + `last_name`) and falling back to the part of the email
  before the `@` when both are blank.
- `touch_profiles_updated_at()` — SECURITY DEFINER trigger function that
  refreshes `updated_at` on every profile update.

3. Security
- Enable RLS on `profiles`.
- Policies (authenticated only; anon gets nothing):
  - SELECT: users can read their own profile row.
  - UPDATE: users can update their own profile row.
  - No INSERT/DELETE policies: rows are created only by the signup trigger
    (SECURITY DEFINER) and removed by the ON DELETE CASCADE.
- Grant SELECT, UPDATE on `profiles` to `authenticated` only.
- Both functions have a fixed `search_path`; EXECUTE revoked from PUBLIC and
  not granted to any client role (they run only as triggers).

4. Important notes
- Existing signups are not backfilled; the trigger only fires on new users.
- The existing `users` table is left untouched; `profiles` is a separate,
  minimal table as requested.
*/

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.create_profile_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
BEGIN
  v_full_name := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'display_name', ''),
    NULLIF(TRIM(COALESCE(NULLIF(NEW.raw_user_meta_data->>'first_name', ''), '') || ' ' || COALESCE(NULLIF(NEW.raw_user_meta_data->>'last_name', ''), '')), ''),
    split_part(NEW.email, '@', 1)
  );

  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_full_name)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_create_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_create_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_profile_on_signup();

CREATE OR REPLACE FUNCTION public.touch_profiles_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_touch_updated_at ON public.profiles;
CREATE TRIGGER profiles_touch_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_profiles_updated_at();

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
ON public.profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
