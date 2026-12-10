import { requirePageAccess } from '@/lib/auth/rbac';
import { adminNavItems } from '@/lib/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { ArrowUpRight, Users, CalendarCheck, CalendarDays, Heart } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface QuickLink {
  label: string;
  description: string;
  icon: typeof Users;
  href: string;
}

export default async function ChurchAdminDashboard() {
  const { user, access } = await requirePageAccess('church_admin', 'super_admin');
  const supabase = createClient();

  const [membersResult, eventsResult, attendanceResult, prayerResult] = await Promise.all([
    supabase.from('members').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null)
      .gte('event_date', new Date().toISOString().slice(0, 10)),
    supabase
      .from('attendance_events')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null)
      .gte('event_date', new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)),
    supabase
      .from('prayer_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open')
      .is('deleted_at', null),
  ]);

  const quickLinks: QuickLink[] = [
    { label: 'Manage Members', description: 'Add, edit, and review member records', icon: Users, href: '/admin/members' },
    { label: 'Manage Attendance', description: 'Record and review service attendance', icon: CalendarCheck, href: '/admin/attendance' },
    { label: 'Manage Events', description: 'Create and update church events', icon: CalendarDays, href: '/events' },
    { label: 'Prayer Requests', description: 'Review and assign prayer requests', icon: Heart, href: '/admin/prayer' },
  ];

  return (
    <AppShell items={adminNavItems} label="Admin Portal" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader title="Church Admin Dashboard" description="Operational management of portal activities" />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Members" value={String(membersResult.count ?? 0)} />
          <StatCard label="Upcoming Events" value={String(eventsResult.count ?? 0)} />
          <StatCard label="Attendance Events (30d)" value={String(attendanceResult.count ?? 0)} />
          <StatCard label="Open Prayer Requests" value={String(prayerResult.count ?? 0)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <Link key={link.label} href={link.href}>
                <Card className="transition-shadow hover:shadow-md">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{link.label}</p>
                      <p className="text-xs text-muted-foreground">{link.description}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Operational Modules</CardTitle>
            <CardDescription>Manage the church&apos;s day-to-day portal activity</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <ToolCard href="/admin/ministries" title="Ministries" description="Manage ministries and their leaders" />
              <ToolCard href="/admin/departments" title="Departments" description="Organize departments and assignments" />
              <ToolCard href="/admin/groups" title="Groups" description="Small groups and their members" />
              <ToolCard href="/admin/communications" title="Communications" description="Send announcements and messages" />
              <ToolCard href="/admin/media" title="Media Library" description="Upload and publish church media" />
              <ToolCard href="/admin/reports" title="Reports" description="Operational and attendance summaries" />
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

function ToolCard({ href, title, description }: { href: string; title: string; description: string }) {
  return (
    <Link href={href}>
      <div className="rounded-lg border p-4 transition-colors hover:bg-muted/50">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
    </Link>
  );
}
