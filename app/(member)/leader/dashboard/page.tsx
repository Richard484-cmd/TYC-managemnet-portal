import { requirePageAccess } from '@/lib/auth/rbac';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, UsersRound, ClipboardList, MessageSquare } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface UnitRecord {
  id: string;
  name: string;
  kind: 'ministry' | 'department' | 'group';
}

export default async function LeaderDashboard() {
  const { user, access } = await requirePageAccess('leader');
  const supabase = createClient();

  // Units this leader is responsible for: ministries, departments, groups
  // where a member record linked to this user has a leader-style role assignment.
  const { data: scopedRoles } = await supabase
    .from('role_assignments')
    .select('role_key, scope_type, scope_id')
    .eq('user_id', user.id)
    .is('revoked_at', null)
    .in('scope_type', ['ministry', 'department', 'group']);

  const units: UnitRecord[] = [];
  for (const assignment of scopedRoles ?? []) {
    const scopeType = assignment.scope_type as UnitRecord['kind'];
    const scopeId = assignment.scope_id;
    if (!scopeId) continue;
    const table = scopeType === 'ministry' ? 'ministries' : scopeType === 'department' ? 'departments' : 'groups';
    const { data: unit } = await supabase
      .from(table)
      .select('id, name')
      .eq('id', scopeId)
      .is('deleted_at', null)
      .maybeSingle();
    if (unit) units.push({ id: unit.id, name: unit.name, kind: scopeType });
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: upcomingEvents } = await supabase
    .from('events')
    .select('id, title, event_date, location')
    .is('deleted_at', null)
    .gte('event_date', today)
    .order('event_date', { ascending: true })
    .limit(5);

  const { count: myTasks } = await supabase
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('assigned_to', user.id)
    .neq('status', 'completed');

  return (
    <AppShell items={memberNavForLeader()} label="Leader Portal" user={user} isAdmin={false}>
      <div className="space-y-6">
        <PageHeader
          title={`Leader Dashboard`}
          description="Your assigned units, activities, and coordination tools"
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={UsersRound} label="My Units" value={String(units.length || 0)} />
          <StatCard icon={ClipboardList} label="Open Tasks" value={String(myTasks ?? 0)} />
          <StatCard icon={CalendarDays} label="Upcoming Events" value={String(upcomingEvents?.length ?? 0)} />
          <StatCard icon={MessageSquare} label="Communications" value="Compose" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>My Assigned Units</CardTitle>
              <CardDescription>Ministries, departments, and groups you lead</CardDescription>
            </CardHeader>
            <CardContent>
              {units.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  No units assigned yet. Contact a Church Admin to be assigned to a ministry, department, or group.
                </p>
              ) : (
                <div className="space-y-3">
                  {units.map((unit) => (
                    <div key={`${unit.kind}-${unit.id}`} className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <p className="text-sm font-medium">{unit.name}</p>
                        <Badge variant="secondary" className="mt-1 capitalize">{unit.kind}</Badge>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Upcoming Church Events</CardTitle>
              <CardDescription>Events your members may participate in</CardDescription>
            </CardHeader>
            <CardContent>
              {(upcomingEvents ?? []).length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No upcoming events scheduled.</p>
              ) : (
                <div className="space-y-3">
                  {(upcomingEvents ?? []).map((event) => (
                    <div key={event.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <p className="text-sm font-medium">{event.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(`${event.event_date}T00:00:00`).toLocaleDateString('en-US', {
                            weekday: 'short', month: 'short', day: 'numeric',
                          })}
                          {event.location ? ` | ${event.location}` : ''}
                        </p>
                      </div>
                      <Link href="/events" className="text-xs font-medium text-primary hover:underline">View</Link>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Leader Tools</CardTitle>
            <CardDescription>Scoped to your assigned units only</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3">
              <ToolCard href="/member/meetings" title="Coordinate Meetings" description="Schedule and join virtual meetings for your unit" />
              <ToolCard href="/admin/tasks" title="Submit Reports" description="Complete assigned tasks and report progress" />
              <ToolCard href="/member/attendance" title="View Attendance" description="Attendance relevant to your unit" />
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

function memberNavForLeader() {
  // Navigation shared with the member portal plus leader-relevant entries.
  return [
    { label: 'Dashboard', href: '/leader/dashboard', icon: 'LayoutDashboard' as const },
    { label: 'My Units', href: '/admin/my-units', icon: 'Building2' as const },
    { label: 'Tasks', href: '/admin/tasks', icon: 'ListTodo' as const },
    { label: 'Events', href: '/events', icon: 'CalendarDays' as const },
    { label: 'Virtual Meetings', href: '/member/meetings', icon: 'Video' as const },
    { label: 'Attendance', href: '/member/attendance', icon: 'CalendarCheck' as const },
    { label: 'Profile', href: '/member/profile', icon: 'UserCog' as const },
  ];
}

function StatCard({ icon: Icon, label, value }: { icon: typeof UsersRound; label: string; value: string }) {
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
