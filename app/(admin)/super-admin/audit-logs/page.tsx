import { requirePageAccess } from '@/lib/auth/rbac';
import { SUPER_ADMIN_NAV_ITEMS } from '@/lib/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { createClient } from '@/lib/supabase/server';
import { ScrollText } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  diff: Record<string, unknown> | null;
  created_at: string;
}

interface ActorInfo {
  id: string;
  display_name: string;
  email: string;
}

export default async function SuperAdminAuditLogsPage() {
  const { user } = await requirePageAccess('super_admin');
  const supabase = createClient();

  const { data: logs, error } = await supabase
    .from('audit_logs')
    .select('id, actor_id, action, entity_type, entity_id, diff, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  const actorIds = Array.from(
    new Set((logs ?? []).map((log) => log.actor_id).filter((id): id is string => Boolean(id)))
  );
  const { data: actors } = actorIds.length
    ? await supabase.from('users').select('id, display_name, email').in('id', actorIds)
    : { data: [] };

  const actorMap = new Map<string, ActorInfo>();
  for (const actor of actors ?? []) {
    actorMap.set(actor.id, actor);
  }

  return (
    <AppShell items={SUPER_ADMIN_NAV_ITEMS} label="Super Admin" user={user} isAdmin>
      <div className="space-y-6">
        <PageHeader
          title="Audit Logs"
          description="Every administrative action, with actor, target, and previous role"
        />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScrollText className="h-5 w-5 text-primary" />
              Recent Activity
            </CardTitle>
            <CardDescription>Most recent 100 entries, newest first</CardDescription>
          </CardHeader>
          <CardContent>
            {error && (
              <p className="py-4 text-center text-sm text-destructive">
                Audit logs could not be loaded. Please refresh the page.
              </p>
            )}
            {!error && (logs ?? []).length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No audit entries yet. Role changes and bootstrap actions will appear here.
              </p>
            )}
            {(logs ?? []).length > 0 && (
              <div className="divide-y">
                {(logs ?? []).map((log) => {
                  const actor = log.actor_id ? actorMap.get(log.actor_id) : null;
                  const details = log.diff as Record<string, unknown> | null;
                  return (
                    <div key={log.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="capitalize">
                          {log.action.replace(/_/g, ' ')}
                        </Badge>
                        <span className="text-sm font-medium">
                          {actor?.display_name ?? 'System'}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {new Date(log.created_at).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {details && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {typeof details.role === 'string' && `Role: ${details.role}`}
                          {typeof details.previous_roles === 'string' &&
                            details.previous_roles &&
                            ` (previously: ${details.previous_roles})`}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
