import { requirePageAccess } from '@/lib/auth/rbac';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { Users, ShieldCheck, ScrollText, Settings2, ArrowUpRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

const SUPER_ADMIN_NAV = [
  { label: 'Dashboard', href: '/super-admin/dashboard', icon: 'LayoutDashboard' as const },
  { label: 'User Management', href: '/super-admin/users', icon: 'Users' as const },
  { label: 'Audit Logs', href: '/super-admin/audit-logs', icon: 'BarChart3' as const },
];

export default async function SuperAdminDashboard() {
  const { user, access } = await requirePageAccess('super_admin');
  const supabase = createClient();

  const [usersResult, rolesResult, auditResult, membersResult] = await Promise.all([
    supabase.from('users').select('id', { count: 'exact', head: true }),
    supabase
      .from('role_assignments')
      .select('id', { count: 'exact', head: true })
      .is('revoked_at', null),
    supabase.from('audit_logs').select('id', { count: 'exact', head: true }),
    supabase.from('members').select('id', { count: 'exact', head: true }).is('deleted_at', null),
  ]);

  const { data: roleBreakdown } = await supabase
    .from('role_assignments')
    .select('role_key')
    .is('revoked_at', null);

  const roleCounts: Record<string, number> = {};
  for (const row of roleBreakdown ?? []) {
    roleCounts[row.role_key] = (roleCounts[row.role_key] ?? 0) + 1;
  }

  return (
    <AppShell items={SUPER_ADMIN_NAV} label="Super Admin" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader title="Super Admin Dashboard" description="Complete system oversight and control" />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={Users} label="User Accounts" value={String(usersResult.count ?? 0)} />
          <StatCard icon={ShieldCheck} label="Active Role Assignments" value={String(rolesResult.count ?? 0)} />
          <StatCard icon={ScrollText} label="Audit Log Entries" value={String(auditResult.count ?? 0)} />
          <StatCard icon={Users} label="Member Records" value={String(membersResult.count ?? 0)} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Role Distribution</CardTitle>
              <CardDescription>Active assignments by role</CardDescription>
            </CardHeader>
            <CardContent>
              {Object.keys(roleCounts).length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No active role assignments.</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(roleCounts).sort((a, b) => b[1] - a[1]).map(([role, count]) => (
                    <div key={role} className="flex items-center justify-between rounded-lg border p-3">
                      <span className="text-sm font-medium capitalize">{role.replace(/_/g, ' ')}</span>
                      <span className="text-sm text-muted-foreground">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>System Control</CardTitle>
              <CardDescription>Central administrative functions</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <ControlRow href="/super-admin/users" title="User & Role Management" description="Search accounts, assign or revoke roles" />
                <ControlRow href="/super-admin/audit-logs" title="Audit Logs" description="Review every administrative action" />
                <ControlRow href="/admin/church/dashboard" title="Church Admin Modules" description="Jump into operational management" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ControlRow({ href, title, description }: { href: string; title: string; description: string }) {
  return (
    <Link href={href}>
      <div className="flex items-center justify-between rounded-lg border p-4 transition-colors hover:bg-muted/50">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
      </div>
    </Link>
  );
}
