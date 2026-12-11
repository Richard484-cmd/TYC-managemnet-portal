'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AlertCircle, CheckCircle2, Loader2, Search, ShieldCheck, KeyRound } from 'lucide-react';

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
}

interface PermissionOverridesClientProps {
  users: ManagedUser[];
  overrides: OverrideRow[];
  rolePermissions: Record<string, string[]>;
  roleOf: string;
}

const CANONICAL_ROLE_LABELS: Record<string, string> = {
  member: 'Member',
  leader: 'Leader',
  church_admin: 'Church Admin',
  pastor: 'Pastor',
  super_admin: 'Super Admin',
};

export function PermissionOverridesClient({
  users,
  overrides,
  rolePermissions,
}: PermissionOverridesClientProps) {
  const [overrideList, setOverrideList] = useState<OverrideRow[]>(overrides);
  const [query, setQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [pickerPermission, setPickerPermission] = useState<string>('');
  const [pickerEffect, setPickerEffect] = useState<string>('grant');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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

  const catalogKeys = useMemo(
    () => Array.from(new Set(Object.values(rolePermissions).flat())).sort(),
    [rolePermissions]
  );

  function effectivePermission(user: ManagedUser, permissionKey: string): 'granted' | 'denied' | 'role' | 'none' {
    const override = overrideMap.get(user.id)?.get(permissionKey);
    if (override === 'deny') return 'denied';
    if (override === 'grant') return 'granted';
    const hasFromRole = user.roles.some((r) => (rolePermissions[r.role_key] ?? []).includes(permissionKey));
    return hasFromRole ? 'role' : 'none';
  }

  function openDetail(user: ManagedUser) {
    setSelectedUser(user);
    setPickerPermission('');
    setPickerEffect('grant');
    setError(null);
    setSuccess(null);
    setDetailOpen(true);
  }

  async function applyOverride() {
    const client = createClient();
    if (!client || !selectedUser || !pickerPermission) {
      setError('Choose a permission first.');
      return;
    }
    setSaving(true);
    setError(null);

    const existing = overrideMap.get(selectedUser.id)?.get(pickerPermission);
    const targetEffect = existing === pickerEffect ? null : pickerEffect;

    try {
      if (targetEffect === null) {
        const { error: clearError } = await client.rpc('clear_user_permission_override', {
          p_target_user: selectedUser.id,
          p_permission_key: pickerPermission,
        });
        if (clearError) {
          setError(clearError.message);
          return;
        }
        setOverrideList((prev) =>
          prev.filter(
            (row) => !(row.user_id === selectedUser.id && row.permission_key === pickerPermission)
          )
        );
        setSuccess(`Override removed — ${pickerPermission} now follows the role default.`);
      } else {
        const { error: setErrorRpc } = await client.rpc('set_user_permission_override', {
          p_target_user: selectedUser.id,
          p_permission_key: pickerPermission,
          p_effect: pickerEffect,
        });
        if (setErrorRpc) {
          setError(setErrorRpc.message);
          return;
        }
        setOverrideList((prev) => {
          const rest = prev.filter(
            (row) => !(row.user_id === selectedUser.id && row.permission_key === pickerPermission)
          );
          return [
            ...rest,
            {
              user_id: selectedUser.id,
              permission_key: pickerPermission,
              effect: pickerEffect,
              granted_at: new Date().toISOString(),
            },
          ];
        });
        setSuccess(
          `${pickerPermission} is now ${pickerEffect === 'grant' ? 'granted to' : 'denied for'} ${selectedUser.display_name}.`
        );
      }
      setPickerPermission('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save the override.');
    } finally {
      setSaving(false);
    }
  }

  const userOverrides = selectedUser
    ? overrideList.filter((row) => row.user_id === selectedUser.id)
    : [];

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
            Pick an account to review and adjust its individual permission overrides.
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
                    const count = overrideMap.get(u.id)?.size ?? 0;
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
                                  {CANONICAL_ROLE_LABELS[r.role_key] ?? r.role_key}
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

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Permission overrides — {selectedUser?.display_name}</DialogTitle>
            <DialogDescription>
              Overrides win over role defaults: a deny blocks a permission the role would give, a
              grant adds one it wouldn&apos;t. All changes are recorded in the audit log.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="perm-select">Permission</Label>
                <Select value={pickerPermission} onValueChange={setPickerPermission}>
                  <SelectTrigger id="perm-select">
                    <SelectValue placeholder="Choose a permission" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    {catalogKeys.map((key) => (
                      <SelectItem key={key} value={key}>
                        {key.replace(/_/g, ' ')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="effect-select">Effect</Label>
                <Select value={pickerEffect} onValueChange={setPickerEffect}>
                  <SelectTrigger id="effect-select" className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="grant">Grant</SelectItem>
                    <SelectItem value="deny">Deny</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={applyOverride} disabled={saving || !pickerPermission}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save override
              </Button>
            </div>
            {pickerPermission && selectedUser && (
              <p className="text-xs text-muted-foreground">
                Currently:{' '}
                {effectivePermission(selectedUser, pickerPermission) === 'granted' && 'granted by override'}
                {effectivePermission(selectedUser, pickerPermission) === 'denied' && 'denied by override'}
                {effectivePermission(selectedUser, pickerPermission) === 'role' && 'from their role'}
                {effectivePermission(selectedUser, pickerPermission) === 'none' && 'not granted'}
                {overrideMap.get(selectedUser.id)?.get(pickerPermission) === pickerEffect &&
                  ' — saving will remove this override'}
              </p>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                Active overrides for this user
              </p>
              {userOverrides.length === 0 ? (
                <p className="text-sm text-muted-foreground">No overrides — everything follows role defaults.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {userOverrides.map((row) => (
                    <li key={row.permission_key} className="flex items-center justify-between px-3 py-2">
                      <span className="text-sm">{row.permission_key.replace(/_/g, ' ')}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant={row.effect === 'deny' ? 'destructive' : 'secondary'}>
                          {row.effect === 'deny' ? 'Denied' : 'Granted'}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={saving}
                          onClick={() => {
                            setPickerPermission(row.permission_key);
                            setPickerEffect(row.effect);
                          }}
                        >
                          Edit
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailOpen(false)} disabled={saving}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
