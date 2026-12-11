import { requirePageAccess } from '@/lib/auth/rbac';
import { SUPER_ADMIN_NAV_ITEMS } from '@/lib/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { createClient } from '@/lib/supabase/server';
import {
  PermissionOverridesClient,
  type OverrideRow,
} from '@/components/admin/users/permission-overrides-client';

export const dynamic = 'force-dynamic';

export interface ManagedUser {
  id: string;
  email: string;
  display_name: string;
  roles: { role_key: string }[];
  unitNames: string[];
}

export default async function SuperAdminPermissionsPage() {
  const { user, access } = await requirePageAccess('super_admin');
  const supabase = createClient();

  const [usersRes, rolePermsRes, overridesRes, ministriesRes, departmentsRes, groupsRes] =
    await Promise.all([
      supabase.from('users').select('id, email, display_name').order('display_name').limit(200),
      supabase.from('role_permissions').select('role_key, permission_key'),
      supabase.rpc('list_user_permission_overrides'),
      supabase.from('ministries').select('id, name, leader_id').not('leader_id', 'is', null),
      supabase.from('departments').select('id, name, leader_id').not('leader_id', 'is', null),
      supabase.from('groups').select('id, name, leader_id').not('leader_id', 'is', null),
    ]);

  const { data: roleAssignments } = await supabase
    .from('role_assignments')
    .select('user_id, role_key')
    .is('revoked_at', null);

  const roleMap = new Map<string, string[]>();
  for (const row of roleAssignments ?? []) {
    const list = roleMap.get(row.user_id) ?? [];
    list.push(row.role_key);
    roleMap.set(row.user_id, list);
  }

  const unitMap = new Map<string, string[]>();
  for (const table of [ministriesRes, departmentsRes, groupsRes]) {
    for (const unit of table.data ?? []) {
      if (!unit.leader_id) continue;
      const names = unitMap.get(unit.leader_id) ?? [];
      names.push(unit.name);
      unitMap.set(unit.leader_id, names);
    }
  }

  const users: ManagedUser[] = (usersRes.data ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    display_name: u.display_name,
    roles: (roleMap.get(u.id) ?? []).map((roleKey) => ({ role_key: roleKey })),
    unitNames: unitMap.get(u.id) ?? [],
  }));

  const overrides: OverrideRow[] = ((overridesRes.data ?? []) as {
    user_id: string;
    permission_key: string;
    effect: string;
    granted_at: string;
  }[]).map((row) => ({
    user_id: row.user_id,
    permission_key: row.permission_key,
    effect: row.effect,
    granted_at: row.granted_at,
  }));

  const rolePermissions: Record<string, string[]> = {};
  for (const row of rolePermsRes.data ?? []) {
    (rolePermissions[row.role_key] ??= []).push(row.permission_key);
  }

  return (
    <AppShell items={SUPER_ADMIN_NAV_ITEMS} label="Super Admin" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader
          title="User Permissions"
          description="Review role permissions and manage individual grant, deny, and default overrides — every change is audited"
        />
        <PermissionOverridesClient
          users={users}
          overrides={overrides}
          rolePermissions={rolePermissions}
          roleOf={access.primaryRole ?? 'member'}
        />
      </div>
    </AppShell>
  );
}
