/*
# Harden permission override functions: self-change guard and Super Admin protection

1. Purpose
- Close two gaps in the per-user permission override functions:
  (a) A Super Admin could previously change their OWN overrides. Now users
      cannot modify their own permission overrides through the RPC at all
      (self-management must go through another Super Admin).
  (b) Super-Admin-only permissions (ones granted exclusively to the
      super_admin role in the role_permissions catalog) could be granted to
      a non-super-admin user via an override, indirectly elevating them.
      Overrides on such permissions are now rejected for non-super-admin
      targets. Deny overrides on them are still allowed (harmless: removing
      access, not adding it).
- `has_permission` already resolves overrides with precedence (deny beats
  role grant; explicit grant adds), so backend enforcement of the three
  states needs no change.

2. Modified functions
- set_user_permission_override: reject p_target_user = auth.uid(); reject
  grant/deny override on a super-admin-exclusive permission when the target
  is not themselves a super_admin (deny remains allowed for super_admins
  and for targets who are super_admins).
- clear_user_permission_override: reject p_target_user = auth.uid().
  Clearing restores the role default by deleting the override row, and this
  was already only callable by a super_admin.

3. Security
- Same grants as before: EXECUTE to authenticated only, functions are
  SECURITY DEFINER with fixed search_path, and every successful change
  writes an audit_logs row.
*/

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
  v_target_is_super boolean;
  v_exclusive_to_super boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in';
  END IF;

  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only a Super Admin can change permission overrides';
  END IF;

  IF p_target_user = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own permission overrides. Ask another Super Admin.';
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

  SELECT EXISTS (
    SELECT 1 FROM public.role_assignments ra
    WHERE ra.user_id = p_target_user AND ra.role_key = 'super_admin' AND ra.revoked_at IS NULL
  ) INTO v_target_is_super;

  SELECT NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.permission_key = p_permission_key
    AND rp.role_key <> 'super_admin'
  ) INTO v_exclusive_to_super;

  IF v_exclusive_to_super AND NOT v_target_is_super AND p_effect = 'grant' THEN
    RAISE EXCEPTION 'This permission is restricted to Super Admins and cannot be granted through an override';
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in';
  END IF;

  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only a Super Admin can change permission overrides';
  END IF;

  IF p_target_user = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own permission overrides. Ask another Super Admin.';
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

REVOKE EXECUTE ON FUNCTION public.set_user_permission_override(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.clear_user_permission_override(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_permission_override(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_user_permission_override(uuid, text) TO authenticated;
