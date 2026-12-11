'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Loader2,
  MinusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export interface OverrideRow {
  user_id: string;
  permission_key: string;
  effect: string;
  granted_at: string;
}

interface ManagedUser {
  id: string;
  email: string;
  display_name: string;
  roles: { role_key: string }[];
  unitNames: string[];
}

interface PermissionOverridesClientProps {
  users: ManagedUser[];
  overrides: OverrideRow[];
  rolePermissions: Record<string, string[]>;
  roleOf: string;
}

type PermState = 'default-granted' | 'default-denied' | 'granted' | 'denied';

interface CatalogCategory {
  label: string;
  keys: string[];
}

const PERMISSION_CATEGORIES: CatalogCategory[] = [
  {
    label: 'Member Management',
    keys: ['view_members', 'create_members', 'edit_members', 'deactivate_members', 'delete_members'],
  },
  {
    label: 'Attendance Management',
    keys: ['manage_attendance', 'view_attendance_summaries', 'view_unit_attendance', 'view_own_attendance'],
  },
  {
    label: 'Event Management',
    keys: ['manage_events', 'view_events'],
  },
  {
    label: 'Ministry and Department Management',
    keys: ['manage_ministries', 'view_unit_members', 'manage_unit_activities', 'communicate_unit_members', 'submit_reports', 'view_ministry_reports'],
  },
  {
    label: 'Media and CMS Management',
    keys: ['manage_media', 'view_media'],
  },
  {
    label: 'Prayer Request Management',
    keys: ['manage_prayer_requests', 'view_prayer_requests', 'submit_prayer_requests'],
  },
  {
    label: 'Giving and Financial Records',
    keys: ['manage_giving', 'view_giving', 'view_giving_own'],
  },
  {
    label: 'Reports and Analytics',
    keys: ['view_reports'],
  },
  {
    label: 'Notifications and Announcements',
    keys: ['manage_announcements', 'view_announcements', 'receive_notifications', 'send_communications'],
  },
  {
    label: 'Meeting Management',
    keys: ['join_virtual_meetings'],
  },
  {
    label: 'User and Role Management',
    keys: ['manage_users', 'assign_roles', 'manage_permissions', 'view_audit_logs', 'view_own_profile', 'edit_own_profile', 'contact_church'],
  },
  {
    label: 'System Configuration',
    keys: ['manage_system_settings'],
  },
];

const SUPER_ADMIN_ONLY_HINT = 'Restricted to Super Admins — cannot be granted to others';

export function PermissionOverridesClient({
  users,
  overrides,
  rolePermissions,
}: PermissionOverridesClientProps) {
  const [overrideList, setOverrideList] = useState<OverrideRow[]>(overrides);
  const [query, setQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [pendingChange, setPendingChange] = useState<{
    permissionKey: string;
    action: 'grant' | 'deny' | 'clear';
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const superAdminExclusive = useMemo(
    () =>
      new Set(
        Object.entries(rolePermissions)
          .filter(([roleKey]) => roleKey === 'super_admin')
          .flatMap(([, keys]) => keys)
          .filter(
            (key) =>
              !Object.entries(rolePermissions).some(
                ([roleKey, keys]) => roleKey !== 'super_admin' && keys.includes(key)
              )
          )
      ),
    [rolePermissions]
  );

  const overrideMap = useMemo(() => {
    const map = new Map<string, Map<string, string>>();
    for (const row of overrideList) {
      const inner = map.get(row.user_id) ?? new Map<string, string>();
      inner.set(row.permission_key, row.effect);
      map.set(row.user_id, inner);
    }
    return map;
  }, [overrideList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.display_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, query]);

  function stateFor(user: ManagedUser, permissionKey: string): PermState {
    const override = overrideMap.get(user.id)?.get(permissionKey);
    if (override === 'deny') return 'denied';
    if (override === 'grant') return 'granted';
    const hasFromRole = user.roles.some(
      (r) => (rolePermissions[r.role_key] ?? []).includes(permissionKey)
    );
    return hasFromRole ? 'default-granted' : 'default-denied';
  }

  function overrideCount(user: ManagedUser): number {
    return overrideMap.get(user.id)?.size ?? 0;
  }

  function openDetail(user: ManagedUser) {
    setSelectedUser(user);
    setError(null);
    setSuccess(null);
    setPendingChange(null);
    setDetailOpen(true);
  }

  function requestChange(user: ManagedUser, permissionKey: string, action: 'grant' | 'deny' | 'clear') {
    setPendingChange({ permissionKey, action });
    setError(null);
  }

  async function confirmChange() {
    const client = createClient();
    if (!client || !selectedUser || !pendingChange) return;

    setSaving(true);
    setError(null);
    const { permissionKey, action } = pendingChange;

    try {
      if (action === 'clear') {
        const { error: clearError } = await client.rpc('clear_user_permission_override', {
          p_target_user: selectedUser.id,
          p_permission_key: permissionKey,
        });
        if (clearError) {
          setError(clearError.message);
          return;
        }
        setOverrideList((prev) =>
          prev.filter(
            (row) => !(row.user_id === selectedUser.id && row.permission_key === permissionKey)
          )
        );
        setSuccess(`${permissionKey.replace(/_/g, ' ')} restored to the role default.`);
      } else {
        const { error: setErrorRpc } = await client.rpc('set_user_permission_override', {
          p_target_user: selectedUser.id,
          p_permission_key: permissionKey,
          p_effect: action,
        });
        if (setErrorRpc) {
          setError(setErrorRpc.message);
          return;
        }
        setOverrideList((prev) => {
          const rest = prev.filter(
            (row) => !(row.user_id === selectedUser.id && row.permission_key === permissionKey)
          );
          return [
            ...rest,
            {
              user_id: selectedUser.id,
              permission_key: permissionKey,
              effect: action,
              granted_at: new Date().toISOString(),
            },
          ];
        });
        setSuccess(
          `${permissionKey.replace(/_/g, ' ')} ${action === 'grant' ? 'granted to' : 'denied for'} ${selectedUser.display_name}.`
        );
      }
      setPendingChange(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save the change.');
    } finally {
      setSaving(false);
    }
  }

  const pendingLabel = (action: 'grant' | 'deny' | 'clear') =>
    action === 'grant' ? 'Grant' : action === 'deny' ? 'Deny' : 'Restore to Default';

  function StateBadge({ state }: { state: PermState }) {
    switch (state) {
      case 'granted':
        return (
          <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
            <CheckCircle2 className="h-3 w-3" /> GRANTED
          </Badge>
        );
      case 'denied':
        return (
          <Badge variant="destructive" className="gap-1">
            <Ban className="h-3 w-3" /> DENIED
          </Badge>
        );
      case 'default-granted':
        return (
          <Badge variant="secondary" className="gap-1">
            <ShieldCheck className="h-3 w-3" /> DEFAULT
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="gap-1 text-muted-foreground">
            <MinusCircle className="h-3 w-3" /> DEFAULT
          </Badge>
        );
    }
  }

  return (
    <div className="space-y-4">
      {success && (
        <div className="flex items-start gap-2 rounded-md bg-green-50 p-3 text-sm text-green-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Accounts
          </CardTitle>
          <CardDescription>
            Open an account to review every permission by category and manage its individual
            overrides.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="overflow-hidden rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Name</th>
                  <th className="px-4 py-3 text-left font-medium">Email</th>
                  <th className="px-4 py-3 text-left font-medium">Role</th>
                  <th className="px-4 py-3 text-left font-medium">Overrides</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No accounts match your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => {
                    const count = overrideCount(u);
                    return (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-medium">{u.display_name}</td>
                        <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                        <td className="px-4 py-3">
                          {u.roles.length === 0 ? (
                            <Badge variant="outline">No role</Badge>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {u.roles.map((r) => (
                                <Badge key={r.role_key} variant="secondary">
                                  {r.role_key.replace(/_/g, ' ')}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {count > 0 ? (
                            <Badge variant="outline">
                              {count} override{count === 1 ? '' : 's'}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="outline" size="sm" onClick={() => openDetail(u)}>
                            Manage
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={detailOpen} onOpenChange={(open) => { if (!saving) setDetailOpen(open); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{selectedUser?.display_name}</DialogTitle>
            <DialogDescription>
              {selectedUser?.email}
              {selectedUser && selectedUser.roles.length > 0 && (
                <> — role: {selectedUser.roles.map((r) => r.role_key.replace(/_/g, ' ')).join(', ')}</>
              )}
              {selectedUser && selectedUser.unitNames.length > 0 && (
                <> — leads: {selectedUser.unitNames.join(', ')}</>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> DEFAULT — inherited from role
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> GRANTED — explicit
                override
              </span>
              <span className="flex items-center gap-1">
                <Ban className="h-3.5 w-3.5 text-destructive" /> DENIED — blocks the role grant
              </span>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {selectedUser &&
              PERMISSION_CATEGORIES.map((category) => {
                const keys = category.keys.filter((key) =>
                  Object.values(rolePermissions).flat().includes(key)
                );
                if (keys.length === 0) return null;
                return (
                  <div key={category.label} className="rounded-lg border">
                    <p className="border-b bg-muted/50 px-3 py-2 text-sm font-medium">
                      {category.label}
                    </p>
                    <ul className="divide-y">
                      {keys.map((key) => {
                        const state = stateFor(selectedUser, key);
                        const isOverride = state === 'granted' || state === 'denied';
                        const isExclusive = superAdminExclusive.has(key);
                        return (
                          <li key={key} className="flex items-center justify-between gap-3 px-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm capitalize">
                                {key.replace(/_/g, ' ')}
                              </p>
                              {isExclusive && (
                                <p className="flex items-center gap-1 text-xs text-amber-700">
                                  <ShieldAlert className="h-3 w-3" /> {SUPER_ADMIN_ONLY_HINT}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <StateBadge state={state} />
                              {state !== 'granted' && !isExclusive && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={saving}
                                  onClick={() => requestChange(selectedUser, key, 'grant')}
                                >
                                  Grant
                                </Button>
                              )}
                              {state !== 'denied' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={saving}
                                  onClick={() => requestChange(selectedUser, key, 'deny')}
                                >
                                  Deny
                                </Button>
                              )}
                              {isOverride && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={saving}
                                  onClick={() => requestChange(selectedUser, key, 'clear')}
                                >
                                  Restore
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailOpen(false)} disabled={saving}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setPendingChange(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingChange && pendingLabel(pendingChange.action)} permission?
            </DialogTitle>
            <DialogDescription>
              {pendingChange && selectedUser && (
                <>
                  You are about to{' '}
                  {pendingChange.action === 'clear'
                    ? 'remove the override on'
                    : pendingChange.action === 'grant'
                      ? 'explicitly grant'
                      : 'explicitly deny'}{' '}
                  <span className="font-medium capitalize">
                    {pendingChange.permissionKey.replace(/_/g, ' ')}
                  </span>{' '}
                  for <span className="font-medium">{selectedUser.display_name}</span>. This takes
                  effect immediately and is recorded in the audit log with your account.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingChange(null)} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={confirmChange}
              disabled={saving}
              variant={pendingChange?.action === 'deny' ? 'destructive' : 'default'}
            >
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
