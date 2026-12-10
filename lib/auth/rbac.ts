import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import type { AppUser, RoleAssignment } from '@/lib/auth/constants';

export const CANONICAL_ROLES = [
  'member',
  'leader',
  'church_admin',
  'pastor',
  'super_admin',
] as const;

export type CanonicalRole = (typeof CANONICAL_ROLES)[number];

// Highest priority first. A user with multiple roles resolves to the first
// match in this list, so access is always deterministic.
export const ROLE_PRIORITY: CanonicalRole[] = [
  'super_admin',
  'pastor',
  'church_admin',
  'leader',
  'member',
];

export const CANONICAL_ROLE_LABELS: Record<CanonicalRole, string> = {
  member: 'Member',
  leader: 'Leader',
  church_admin: 'Church Admin',
  pastor: 'Pastor',
  super_admin: 'Super Admin',
};

export const CANONICAL_ROLE_DASHBOARDS: Record<CanonicalRole, string> = {
  member: '/member/dashboard',
  leader: '/leader/dashboard',
  church_admin: '/admin/church/dashboard',
  pastor: '/pastor/dashboard',
  super_admin: '/super-admin/dashboard',
};

export interface ResolvedAccess {
  roles: CanonicalRole[];
  primaryRole: CanonicalRole | null;
  dashboard: string;
  permissions: string[];
  hasPermission: (permission: string) => boolean;
}

export async function resolveAccess(userId: string): Promise<ResolvedAccess> {
  const supabase = createClient();

  const [{ data: roleData }, { data: permData }] = await Promise.all([
    supabase
      .from('role_assignments')
      .select('role_key')
      .eq('user_id', userId)
      .is('revoked_at', null),
    supabase.rpc('user_permissions_for', { p_user: userId }),
  ]);

  const rawRoles = (roleData ?? []).map((r) => r.role_key as string);
  const roles = ROLE_PRIORITY.filter((canonical) => rawRoles.includes(canonical));
  const primaryRole = roles[0] ?? null;
  const permissions = (permData as { permission_key: string }[] | null)?.map(
    (p) => p.permission_key
  ) ?? [];

  return {
    roles,
    primaryRole,
    dashboard: primaryRole ? CANONICAL_ROLE_DASHBOARDS[primaryRole] : '/member/dashboard',
    permissions,
    hasPermission: (permission: string) => permissions.includes(permission),
  };
}

/**
 * Server-side gate for a page: requires sign-in, a verified email, and at
 * least one of the given canonical roles (default: any signed-in user).
 * Redirects unauthenticated users to login, unverified to verify-email, and
 * unauthorized to /unauthorized.
 */
export async function requirePageAccess(...allowedRoles: CanonicalRole[]) {
  const authUser = await requireUser();
  const access = await resolveAccess(authUser.id);

  if (!authUser.email_confirmed_at && !authUser.phone_confirmed_at) {
    redirect('/verify-email');
  }

  if (allowedRoles.length > 0 && (!access.primaryRole || !allowedRoles.includes(access.primaryRole))) {
    redirect('/unauthorized');
  }

  const appUser = await getCurrentAppUser(authUser.id);
  if (!appUser) redirect('/unauthorized');

  return { user: appUser, access };
}

async function requireUser() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return user;
}

async function getCurrentAppUser(userId: string): Promise<AppUser | null> {
  const supabase = createClient();
  const { data: profile } = await supabase
    .from('users')
    .select('id, email, display_name, first_name, last_name, phone, avatar_url, status')
    .eq('id', userId)
    .maybeSingle();

  if (!profile || profile.status === 'suspended') return null;

  const { data: roleAssignments } = await supabase
    .from('role_assignments')
    .select('id, user_id, role_key, scope_type, scope_id, granted_at, revoked_at')
    .eq('user_id', userId)
    .is('revoked_at', null);

  return {
    ...profile,
    roles: (roleAssignments as RoleAssignment[]) ?? [],
  };
}

export function requirePermission(access: ResolvedAccess, permission: string) {
  if (!access.hasPermission(permission)) redirect('/unauthorized');
}
