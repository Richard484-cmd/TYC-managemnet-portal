/*
# Exclude bootstrap secret from staff settings read policy

1. Purpose
- The `church_settings_select_staff` policy previously let admin/pastor/
  super_admin read every church_settings row, including the one-time
  `super_admin_bootstrap_secret`. Before any Super Admin exists, a pastor or
  admin could read the secret and claim Super Admin via the bootstrap RPC.
- This migration re-creates that policy so the bootstrap secret row is never
  readable by any client role. Only the `bootstrap_super_admin` SECURITY
  DEFINER function reads it.

2. Security changes
- DROP and re-CREATE `church_settings_select_staff` with the secret key
  excluded from the USING clause.
*/

DROP POLICY IF EXISTS "church_settings_select_staff" ON public.church_settings;

CREATE POLICY "church_settings_select_staff"
ON public.church_settings FOR SELECT
TO authenticated
USING (
  key <> 'super_admin_bootstrap_secret'
  AND (
    has_role(auth.uid(), 'admin'::text)
    OR has_role(auth.uid(), 'super_admin'::text)
    OR has_role(auth.uid(), 'pastor'::text)
  )
);
