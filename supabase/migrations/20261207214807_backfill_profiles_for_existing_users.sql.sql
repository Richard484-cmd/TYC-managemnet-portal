/*
# Backfill profiles for existing users

1. Purpose
- The signup trigger that creates `profiles` rows only fires on NEW signups.
  This migration creates a profile row for every existing auth account that
  does not have one yet, using the same name resolution rules:
  prefer `display_name`, then `first_name` + `last_name` from the auth user's
  metadata, then the email prefix as the final fallback.

2. Data changes
- Inserts missing rows into `public.profiles`. Existing profile rows (and any
  names already saved) are left untouched (ON CONFLICT DO NOTHING).

3. Security
- No RLS, policy, or grant changes.
*/

INSERT INTO public.profiles (id, email, full_name)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(
    NULLIF(u.raw_user_meta_data->>'display_name', ''),
    NULLIF(TRIM(COALESCE(NULLIF(u.raw_user_meta_data->>'first_name', ''), '') || ' ' || COALESCE(NULLIF(u.raw_user_meta_data->>'last_name', ''), '')), ''),
    split_part(u.email, '@', 1)
  )
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (id) DO NOTHING;
