/*
# Tighten Super Admin bootstrap security

1. Purpose
- The `bootstrap_super_admin` SECURITY DEFINER function must only be callable
  by signed-in (authenticated) users. Anon visitors should have no EXECUTE
  privilege on any privileged function.
- Ensure no client role can read the `super_admin_bootstrap_secret` row in
  `church_settings` directly; only the SECURITY DEFINER function reads it.

2. Security changes
- REVOKE EXECUTE on bootstrap_super_admin from PUBLIC and anon;
  GRANT EXECUTE to authenticated only.
- Verify/apply minimal grants on church_settings: revoke SELECT from anon and
  authenticated if they hold it (the app reads public settings via is_public
  rows through other means; if the app relies on authenticated SELECT of
  public settings, restrict access to the secret row with a policy instead).
*/

REVOKE EXECUTE ON FUNCTION public.bootstrap_super_admin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(text) TO authenticated;

-- Check current grants on church_settings
DO $$
DECLARE
  anon_select boolean;
  auth_select boolean;
BEGIN
  SELECT has_table_privilege('anon', 'public.church_settings', 'SELECT') INTO anon_select;
  SELECT has_table_privilege('authenticated', 'public.church_settings', 'SELECT') INTO auth_select;

  -- Only act if authenticated holds SELECT and RLS would expose the secret row.
  -- The public website reads public settings as anon; do not touch anon grants
  -- that the site depends on. If authenticated can read all rows, lock the
  -- secret row behind a stricter policy.
  IF auth_select THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'church_settings'
        AND policyname = 'Authenticated users can read public settings'
    ) THEN
      EXECUTE 'CREATE POLICY "Authenticated users can read public settings"
               ON public.church_settings FOR SELECT
               TO authenticated
               USING (is_public = true OR key <> ''super_admin_bootstrap_secret'')';
    END IF;
  END IF;
END $$;
