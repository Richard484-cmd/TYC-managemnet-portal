import { requirePageAccess } from '@/lib/auth/rbac';
import { SUPER_ADMIN_NAV_ITEMS } from '@/lib/navigation';

import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { createClient } from '@/lib/supabase/server';
import { UserManagementClient } from '@/components/admin/users/user-management-client';

export const dynamic = 'force-dynamic';

interface ManagedUser {
  id: string;
  email: string;
  display_name: string;
  status: string;
  roles: { role_key: string; scope_type: string; scope_id: string | null }[];
}

export default async function SuperAdminUsersPage() {
  const { user, access } = await requirePageAccess('super_admin');
  const supabase = createClient();

  const { data: usersData, error } = await supabase
    .from('users')
    .select('id, email, display_name, status')
    .order('created_at', { ascending: false })
    .limit(200);

  const { data: roleData } = await supabase
    .from('role_assignments')
    .select('user_id, role_key, scope_type, scope_id')
    .is('revoked_at', null);

  const roleMap = new Map<string, { role_key: string; scope_type: string; scope_id: string | null }[]>();
  for (const row of roleData ?? []) {
    const list = roleMap.get(row.user_id) ?? [];
    list.push({ role_key: row.role_key, scope_type: row.scope_type, scope_id: row.scope_id });
    roleMap.set(row.user_id, list);
  }

  const users: ManagedUser[] = (usersData ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    display_name: u.display_name,
    status: u.status,
    roles: roleMap.get(u.id) ?? [],
  }));

  return (
    <AppShell items={SUPER_ADMIN_NAV_ITEMS} label="Super Admin" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader
          title="User & Role Management"
          description="Search accounts, assign roles, and review access — all changes are audited"
        />
        <UserManagementClient
          initialUsers={users}
          currentUserId={user.id}
          loadError={Boolean(error)}
        />
      </div>
    </AppShell>
  );
}
