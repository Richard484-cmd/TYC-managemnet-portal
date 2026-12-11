/*
# Per-user permission overrides: guarded read/write functions

1. Purpose
- Phase 7 granular permission management: Super Admins can grant or deny
  individual permissions for a specific user, on top of (or against) the
  permissions their role provides.
- `user_permissions` rows are NOT writable by clients (RLS has no INSERT/
  UPDATE/DELETE policies), so all writes go through these SECURITY DEFINER
  functions, which validate the caller, the target user, the permission key,
  and write an audit entry for every change.

2. New functions (all SECURITY DEFINER, fixed search_path)
- `list_user_permission_overrides()` — returns every override row
  (user_id, permission_key, effect, granted_at). Callable by super_admin only.
- `user_permission_overrides(p_user uuid)` — returns one user's overrides.
  Callable by super_admin only.
- `set_user_permission_override(p_target_user uuid, p_permission_key text,
  p_effect text)` — upserts a 'grant' or 'deny' override. Validations:
  caller is super_admin; target user exists in users; p_effect is
  'grant' or 'deny'; p_permission_key exists in role_permissions catalog.
  Audits action 'permission_override_set' with previous effect in diff.
- `clear_user_permission_override(p_target_user uuid, p_permission_key text)`
  — removes an override (back to role default). Caller must be super_admin.
  Audits action 'permission_override_cleared'.

3. Security
- REVOKE EXECUTE from PUBLIC/anon, GRANT to authenticated; the super_admin
  guard inside each function enforces authorization (RLS on user_permissions
  already prevents direct client writes; these functions run as owner).
- Reads use the functions because user_permissions SELECT is owner-only.
- Audit rows use real audit_logs columns (actor_id, action, entity_type,
  entity_id, diff), matching the corrected schema.
*/

CREATE OR REPLACE FUNCTION public.list_user_permission_overrides()
RETURNS TABLE(user_id uuid, permission_key text, effect text, granted_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
SELECT up.user_id, up.permission_key, up.effect, up.granted_at
FROM public.user_permissions up
WHERE public.has_role(auth.uid(), 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.user_permission_overrides(p_user uuid)
RETURNS TABLE(permission_key text, effect text, granted_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
SELECT up.permission_key, up.effect, up.granted_at
FROM public.user_permissions up
WHERE up.user_id = p_user
AND public.has_role(auth.uid(), 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.set_user_permission_override(
  p_target_user uuid,
  p_permission_key text,
  p_effect text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_previous text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only a Super Admin can change permission overrides';
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_target_user) THEN
    RAISE EXCEPTION 'Target user not found';
  END IF;

  IF p_effect NOT IN ('grant', 'deny') THEN
    RAISE EXCEPTION 'Effect must be grant or deny';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp WHERE rp.permission_key = p_permission_key
  ) THEN
    RAISE EXCEPTION 'Unknown permission key';
  END IF;

  SELECT up.effect INTO v_previous
  FROM public.user_permissions up
  WHERE up.user_id = p_target_user AND up.permission_key = p_permission_key;

  INSERT INTO public.user_permissions (user_id, permission_key, effect, granted_by, granted_at)
  VALUES (p_target_user, p_permission_key, p_effect, auth.uid(), now())
  ON CONFLICT (user_id, permission_key)
  DO UPDATE SET effect = EXCLUDED.effect, granted_by = EXCLUDED.granted_by, granted_at = now();

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (
    auth.uid(),
    'permission_override_set',
    'user',
    p_target_user,
    jsonb_build_object(
      'permission_key', p_permission_key,
      'effect', p_effect,
      'previous_effect', v_previous
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_user_permission_override(
  p_target_user uuid,
  p_permission_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_previous text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only a Super Admin can change permission overrides';
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in';
  END IF;

  SELECT up.effect INTO v_previous
  FROM public.user_permissions up
  WHERE up.user_id = p_target_user AND up.permission_key = p_permission_key;

  IF v_previous IS NULL THEN
    RAISE EXCEPTION 'No override exists for this permission';
  END IF;

  DELETE FROM public.user_permissions up
  WHERE up.user_id = p_target_user AND up.permission_key = p_permission_key;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, diff)
  VALUES (
    auth.uid(),
    'permission_override_cleared',
    'user',
    p_target_user,
    jsonb_build_object(
      'permission_key', p_permission_key,
      'previous_effect', v_previous
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.list_user_permission_overrides() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_permission_overrides(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_user_permission_override(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.clear_user_permission_override(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_user_permission_overrides() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_permission_overrides(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_permission_override(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_user_permission_override(uuid, text) TO authenticated;
