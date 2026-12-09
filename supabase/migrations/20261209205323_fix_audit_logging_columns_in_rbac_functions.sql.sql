/*
# Fix audit logging columns in RBAC functions

1. Purpose
- The audit_logs table stores the acting user in `actor_id` and context in
  `entity_type` / `entity_id` / `diff` — not in a `user_id` column. The three
  functions that write audit entries referenced the wrong column names, so
  every role change, revocation, and bootstrap would have failed.

2. Functions corrected
- `log_admin_action` — writes actor_id, action, entity_type, entity_id, diff.
- `assign_role` — same correction.
- `revoke_role` — same correction.
- `bootstrap_super_admin` — same correction.

3. Security
- No RLS, policy, or grant changes; same function signatures and privileges.
*/

CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_action text,
  p_target_user uuid DEFAULT NULL,
  p_details jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (
    auth.uid(),
    p_action,
    CASE WHEN p_target_user IS NULL THEN 'system' ELSE 'user' END,
    p_target_user,
    p_details
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_role(
  p_target_user uuid,
  p_role_key text,
  p_scope_type text DEFAULT 'church',
  p_scope_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_previous text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_permission(v_caller, 'assign_roles') THEN
    RAISE EXCEPTION 'You do not have permission to assign roles';
  END IF;

  IF p_target_user = v_caller THEN
    RAISE EXCEPTION 'You cannot change your own role';
  END IF;

  IF p_role_key NOT IN ('member','leader','church_admin','pastor','super_admin') THEN
    RAISE EXCEPTION 'Unknown role';
  END IF;

  SELECT string_agg(role_key, ', ') INTO v_previous
  FROM public.role_assignments
  WHERE user_id = p_target_user AND revoked_at IS NULL;

  IF p_role_key = 'super_admin' THEN
    IF EXISTS (
      SELECT 1 FROM public.role_assignments
      WHERE user_id = p_target_user AND role_key = 'super_admin' AND revoked_at IS NULL
    ) AND public.count_active_super_admins() <= 1 THEN
      RAISE EXCEPTION 'Cannot remove the last active Super Admin';
    END IF;
  END IF;

  UPDATE public.role_assignments
  SET revoked_at = now(), revoked_by = v_caller
  WHERE user_id = p_target_user AND role_key = p_role_key
    AND scope_type = p_scope_type
    AND ((p_scope_id IS NULL AND scope_id IS NULL) OR scope_id = p_scope_id)
    AND revoked_at IS NULL;

  INSERT INTO public.role_assignments (user_id, role_key, scope_type, scope_id, granted_by)
  VALUES (p_target_user, p_role_key, p_scope_type, p_scope_id, v_caller);

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (
    v_caller,
    'role_assigned',
    'user',
    p_target_user,
    jsonb_build_object(
      'role', p_role_key,
      'scope_type', p_scope_type,
      'scope_id', p_scope_id,
      'previous_roles', v_previous
    )
  );

  RETURN jsonb_build_object('ok', true, 'role', p_role_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_role(
  p_target_user uuid,
  p_role_key text,
  p_scope_type text DEFAULT 'church',
  p_scope_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_permission(v_caller, 'assign_roles') THEN
    RAISE EXCEPTION 'You do not have permission to revoke roles';
  END IF;

  IF p_role_key = 'super_admin' AND public.count_active_super_admins() <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last active Super Admin';
  END IF;

  UPDATE public.role_assignments
  SET revoked_at = now(), revoked_by = v_caller
  WHERE user_id = p_target_user AND role_key = p_role_key
    AND scope_type = p_scope_type
    AND ((p_scope_id IS NULL AND scope_id IS NULL) OR scope_id = p_scope_id)
    AND revoked_at IS NULL;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (
    v_caller,
    'role_revoked',
    'user',
    p_target_user,
    jsonb_build_object('role', p_role_key, 'scope_type', p_scope_type, 'scope_id', p_scope_id)
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_super_admin(p_secret text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to complete setup';
  END IF;

  IF public.count_active_super_admins() > 0 THEN
    RAISE EXCEPTION 'A Super Admin already exists. Bootstrap is closed.';
  END IF;

  SELECT value INTO v_expected
  FROM public.church_settings
  WHERE key = 'super_admin_bootstrap_secret';

  IF v_expected IS NULL THEN
    RAISE EXCEPTION 'Bootstrap is not configured. Add the bootstrap secret in church settings first.';
  END IF;

  IF p_secret IS NULL OR p_secret <> (v_expected ->> 'value') THEN
    RAISE EXCEPTION 'Invalid setup code';
  END IF;

  INSERT INTO public.role_assignments (user_id, role_key, scope_type, scope_id, granted_by)
  VALUES (auth.uid(), 'super_admin', 'church', NULL, auth.uid())
  ON CONFLICT (user_id, role_key, scope_type, scope_id) DO UPDATE
    SET revoked_at = NULL, revoked_by = NULL;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (auth.uid(), 'bootstrap_super_admin', 'user', auth.uid(),
          jsonb_build_object('method', 'setup_code'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_admin_action(text, uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.assign_role(uuid, text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revoke_role(uuid, text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bootstrap_super_admin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_admin_action(text, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_role(uuid, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_role(uuid, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(text) TO anon, authenticated;
