import { requirePageAccess } from '@/lib/auth/rbac';
import { adminNavItems } from '@/lib/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { Users, TrendingUp, CalendarCheck, Heart } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PastorDashboard() {
  const { user, access } = await requirePageAccess('pastor', 'super_admin');
  const supabase = createClient();

  const [membersResult, newMembersResult, attendanceResult, prayerResult, ministriesResult] =
    await Promise.all([
      supabase.from('members').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      supabase
        .from('members')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null)
        .gte('join_date', new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10)),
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
      supabase.from('ministries').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    ]);

  const { data: recentPrayers } = await supabase
    .from('prayer_requests')
    .select('id, title, status, created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(5);

  const { data: upcomingEvents } = await supabase
    .from('events')
    .select('id, title, event_date')
    .is('deleted_at', null)
    .gte('event_date', new Date().toISOString().slice(0, 10))
    .order('event_date', { ascending: true })
    .limit(5);

  return (
    <AppShell items={adminNavItems} label="Pastoral Portal" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader title="Pastor Dashboard" description="Pastoral oversight and church leadership summaries" />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard icon={Users} label="Total Members" value={String(membersResult.count ?? 0)} />
          <StatCard icon={TrendingUp} label="New Members (90d)" value={String(newMembersResult.count ?? 0)} />
          <StatCard icon={CalendarCheck} label="Services (30d)" value={String(attendanceResult.count ?? 0)} />
          <StatCard icon={Heart} label="Open Prayers" value={String(prayerResult.count ?? 0)} />
          <StatCard icon={Users} label="Active Ministries" value={String(ministriesResult.count ?? 0)} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Recent Prayer Requests</CardTitle>
              <CardDescription>Latest requests needing pastoral attention</CardDescription>
            </CardHeader>
            <CardContent>
              {(recentPrayers ?? []).length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No prayer requests yet.</p>
              ) : (
                <div className="space-y-3">
                  {(recentPrayers ?? []).map((prayer) => (
                    <div key={prayer.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{prayer.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(prayer.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </p>
                      </div>
                      <Badge variant="secondary" className="capitalize">{prayer.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Upcoming Activities</CardTitle>
              <CardDescription>Church events on the horizon</CardDescription>
            </CardHeader>
            <CardContent>
              {(upcomingEvents ?? []).length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No upcoming events.</p>
              ) : (
                <div className="space-y-3">
                  {(upcomingEvents ?? []).map((event) => (
                    <div key={event.id} className="rounded-lg border p-3">
                      <p className="text-sm font-medium">{event.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(`${event.event_date}T00:00:00`).toLocaleDateString('en-US', {
                          weekday: 'short', month: 'long', day: 'numeric',
                        })}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Pastoral Tools</CardTitle>
            <CardDescription>Leadership oversight functions</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3">
              <ToolCard href="/admin/reports/membership" title="Membership Growth" description="Membership trends over time" />
              <ToolCard href="/admin/reports/attendance" title="Attendance Reports" description="Service attendance summaries" />
              <ToolCard href="/admin/prayer" title="Prayer Oversight" description="Review and assign prayer requests" />
            </div>
          </CardContent>
        </Card>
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
