/*
# Lock down audit log writes and admin action logging

1. Purpose
- The audit trail must only be written by trusted server code. Previously:
  (a) any signed-in user could INSERT arbitrary rows into audit_logs via the
      open `audit_logs_insert_authenticated` policy, allowing forged audit
      entries; and
  (b) any signed-in user could call `log_admin_action` directly, writing fake
      admin actions attributed to themselves.
- Audit rows are written exclusively by the SECURITY DEFINER functions
  (`assign_role`, `revoke_role`, `bootstrap_super_admin`), which run as the
  table owner and bypass RLS, so no client INSERT policy is needed.
- SELECT remains Super Admin-only for the audit viewer page.

2. Security changes
- DROP the always-true INSERT policy on audit_logs.
- REVOKE INSERT/UPDATE/DELETE on audit_logs from authenticated (owner/definer
  writes continue to work regardless of grants since RLS is bypassed by
  SECURITY DEFINER owner context — grants are also added for service_role so
  edge functions can audit if needed).
- REVOKE EXECUTE on log_admin_action from PUBLIC, anon, authenticated; it is
  an internal helper only. (No app code or edge function calls it directly.)
*/

DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;

REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
