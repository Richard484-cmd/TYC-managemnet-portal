/*
# Five-role RBAC model with granular permissions, audit logging, and Super Admin bootstrap

1. Purpose
- Restructure the role catalog around the five TYC portal roles:
  MEMBER, LEADER, CHURCH ADMIN, PASTOR, SUPER ADMIN.
- Legacy role keys remain in the catalog for historical data but are no
  longer granted to new accounts.
- Adds a granular permission system and audit logging for role changes.

2. New tables
- `role_permissions` — permission catalog per role:
  - `role_key` (text, FK roles) + `permission_key` (text) as primary key
  - `granted_at` (timestamptz)
- `user_permissions` — per-user permission overrides (grant/deny) set by a
  Super Admin:
  - `id` (uuid pk), `user_id` (FK public.users cascade), `permission_key`,
    `effect` ('grant' | 'deny'), `granted_by`, `granted_at`,
    unique on (user_id, permission_key)

3. Modified tables
- `roles` catalog: inserts the five canonical roles (idempotent).
- `audit_logs`: adds nullable `target_user_id` (uuid) and `details` (jsonb)
  columns; existing rows unaffected.

4. New functions (all SECURITY DEFINER, fixed search_path)
- `user_permissions_for(p_user uuid)` — effective permissions: role
  permissions + explicit user grants, minus explicit user denies.
- `has_permission(p_user uuid, p_permission text)` — boolean check.
- `log_admin_action(p_action, p_target_user, p_details)` — appends to
  audit_logs with actor = auth.uid().
- `assign_role(...)` / `revoke_role(...)` — server-side role changes guarded
  by the `assign_roles` permission; blocks self role changes and removal of
  the last active super_admin; writes audit entries.
- `count_active_super_admins()` — guard helper.
- `bootstrap_super_admin(p_secret)` — one-time setup: grants the signed-in
  caller super_admin only while zero super_admins exist and the secret
  matches church_settings key 'super_admin_bootstrap_secret'.

5. Security
- RLS enabled on `role_permissions` and `user_permissions`.
  - authenticated can SELECT role_permissions (public catalog) and their own
    user_permissions rows.
  - No client write policies: writes go through SECURITY DEFINER functions
    or service_role.
- EXECUTE on new functions revoked from PUBLIC/anon, granted per purpose
  (bootstrap to anon+authenticated for the one-time setup page; the rest to
  authenticated/service_role only).
*/

-- ============================================================
-- STEP 1: canonical roles
-- ============================================================
INSERT INTO public.roles (role_key, name, description, is_system)
VALUES
  ('member',      'Member',       'Ordinary registered user of the TYC portal', true),
  ('leader',      'Leader',       'Appointed leader of a ministry, department, or group', true),
  ('church_admin','Church Admin', 'Manages portal operations: members, events, attendance, content', true),
  ('pastor',      'Pastor',       'Pastoral oversight and church leadership dashboards', true),
  ('super_admin', 'Super Admin',  'Highest authority: users, roles, permissions, audit, platform settings', true)
ON CONFLICT (role_key) DO NOTHING;

-- ============================================================
-- STEP 2: permission tables and default catalog
-- ============================================================
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_key       text NOT NULL REFERENCES public.roles(role_key) ON DELETE CASCADE,
  permission_key text NOT NULL,
  granted_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE IF NOT EXISTS public.user_permissions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  permission_key text NOT NULL,
  effect         text NOT NULL DEFAULT 'grant' CHECK (effect IN ('grant','deny')),
  granted_by     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  granted_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, permission_key)
);

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.role_permissions (role_key, permission_key)
VALUES
  -- MEMBER
  ('member', 'view_own_profile'),
  ('member', 'edit_own_profile'),
  ('member', 'view_own_attendance'),
  ('member', 'view_events'),
  ('member', 'view_media'),
  ('member', 'join_virtual_meetings'),
  ('member', 'submit_prayer_requests'),
  ('member', 'view_announcements'),
  ('member', 'view_giving_own'),
  ('member', 'receive_notifications'),
  ('member', 'contact_church'),
  -- LEADER
  ('leader', 'view_own_profile'),
  ('leader', 'edit_own_profile'),
  ('leader', 'view_own_attendance'),
  ('leader', 'view_events'),
  ('leader', 'view_media'),
  ('leader', 'join_virtual_meetings'),
  ('leader', 'submit_prayer_requests'),
  ('leader', 'view_announcements'),
  ('leader', 'view_giving_own'),
  ('leader', 'receive_notifications'),
  ('leader', 'contact_church'),
  ('leader', 'view_unit_members'),
  ('leader', 'manage_unit_activities'),
  ('leader', 'view_unit_attendance'),
  ('leader', 'communicate_unit_members'),
  ('leader', 'submit_reports'),
  -- CHURCH ADMIN
  ('church_admin', 'view_events'),
  ('church_admin', 'view_media'),
  ('church_admin', 'view_announcements'),
  ('church_admin', 'receive_notifications'),
  ('church_admin', 'view_members'),
  ('church_admin', 'create_members'),
  ('church_admin', 'edit_members'),
  ('church_admin', 'deactivate_members'),
  ('church_admin', 'manage_attendance'),
  ('church_admin', 'manage_events'),
  ('church_admin', 'manage_ministries'),
  ('church_admin', 'manage_announcements'),
  ('church_admin', 'manage_media'),
  ('church_admin', 'manage_prayer_requests'),
  ('church_admin', 'view_reports'),
  ('church_admin', 'send_communications'),
  -- PASTOR
  ('pastor', 'view_events'),
  ('pastor', 'view_media'),
  ('pastor', 'view_announcements'),
  ('pastor', 'receive_notifications'),
  ('pastor', 'view_members'),
  ('pastor', 'view_reports'),
  ('pastor', 'view_attendance_summaries'),
  ('pastor', 'view_prayer_requests'),
  ('pastor', 'manage_prayer_requests'),
  ('pastor', 'view_ministry_reports'),
  ('pastor', 'send_communications'),
  -- SUPER ADMIN
  ('super_admin', 'view_members'),
  ('super_admin', 'create_members'),
  ('super_admin', 'edit_members'),
  ('super_admin', 'deactivate_members'),
  ('super_admin', 'delete_members'),
  ('super_admin', 'manage_attendance'),
  ('super_admin', 'manage_events'),
  ('super_admin', 'manage_ministries'),
  ('super_admin', 'manage_announcements'),
  ('super_admin', 'manage_media'),
  ('super_admin', 'manage_prayer_requests'),
  ('super_admin', 'manage_giving'),
  ('super_admin', 'view_reports'),
  ('super_admin', 'send_communications'),
  ('super_admin', 'view_giving'),
  ('super_admin', 'manage_users'),
  ('super_admin', 'assign_roles'),
  ('super_admin', 'manage_permissions'),
  ('super_admin', 'view_audit_logs'),
  ('super_admin', 'manage_system_settings'),
  ('super_admin', 'view_unit_members'),
  ('super_admin', 'manage_unit_activities'),
  ('super_admin', 'view_unit_attendance'),
  ('super_admin', 'communicate_unit_members'),
  ('super_admin', 'submit_reports'),
  ('super_admin', 'view_attendance_summaries'),
  ('super_admin', 'view_prayer_requests'),
  ('super_admin', 'view_ministry_reports')
ON CONFLICT (role_key, permission_key) DO NOTHING;

-- ============================================================
-- STEP 3: RLS policies and grants
-- ============================================================
DROP POLICY IF EXISTS "role_permissions_select_authenticated" ON public.role_permissions;
CREATE POLICY "role_permissions_select_authenticated"
ON public.role_permissions FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "user_permissions_select_own" ON public.user_permissions;
CREATE POLICY "user_permissions_select_own"
ON public.user_permissions FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

GRANT SELECT ON public.role_permissions TO authenticated;
GRANT SELECT ON public.user_permissions TO authenticated;
GRANT ALL ON public.role_permissions TO service_role;
GRANT ALL ON public.user_permissions TO service_role;

-- ============================================================
-- STEP 4: permission resolution functions
-- ============================================================
CREATE OR REPLACE FUNCTION public.user_permissions_for(p_user uuid)
RETURNS TABLE (permission_key text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rp.permission_key
  FROM public.role_assignments ra
  JOIN public.role_permissions rp ON rp.role_key = ra.role_key
  WHERE ra.user_id = p_user AND ra.revoked_at IS NULL
  UNION
  SELECT up.permission_key
  FROM public.user_permissions up
  WHERE up.user_id = p_user AND up.effect = 'grant'
  EXCEPT
  SELECT up.permission_key
  FROM public.user_permissions up
  WHERE up.user_id = p_user AND up.effect = 'deny';
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_user uuid, p_permission text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_permissions_for(p_user) WHERE permission_key = p_permission);
$$;

-- ============================================================
-- STEP 5: audit logging support
-- ============================================================
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS target_user_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS details jsonb;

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
  INSERT INTO public.audit_logs (user_id, action, target_user_id, details, created_at)
  VALUES (auth.uid(), p_action, p_target_user, p_details, now());
END;
$$;

-- ============================================================
-- STEP 6: guarded role assignment / revocation
-- ============================================================
CREATE OR REPLACE FUNCTION public.count_active_super_admins()
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT count(*)::int FROM public.role_assignments
  WHERE role_key = 'super_admin' AND revoked_at IS NULL;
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

  INSERT INTO public.audit_logs (user_id, action, target_user_id, details, created_at)
  VALUES (
    v_caller,
    'role_assigned',
    p_target_user,
    jsonb_build_object(
      'role', p_role_key,
      'scope_type', p_scope_type,
      'scope_id', p_scope_id,
      'previous_roles', v_previous
    ),
    now()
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

  INSERT INTO public.audit_logs (user_id, action, target_user_id, details, created_at)
  VALUES (
    v_caller,
    'role_revoked',
    p_target_user,
    jsonb_build_object('role', p_role_key, 'scope_type', p_scope_type, 'scope_id', p_scope_id),
    now()
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================
-- STEP 7: one-time Super Admin bootstrap
-- ============================================================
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

  INSERT INTO public.audit_logs (user_id, action, target_user_id, details, created_at)
  VALUES (auth.uid(), 'bootstrap_super_admin', auth.uid(),
          jsonb_build_object('method', 'setup_code'), now());

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================
-- STEP 8: function grants
-- ============================================================
REVOKE EXECUTE ON FUNCTION public.user_permissions_for(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(text, uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.assign_role(uuid, text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revoke_role(uuid, text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.count_active_super_admins() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bootstrap_super_admin(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.user_permissions_for(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_admin_action(text, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_role(uuid, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_role(uuid, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.count_active_super_admins() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(text) TO anon, authenticated;
