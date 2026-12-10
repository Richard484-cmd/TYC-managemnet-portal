'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AlertCircle, CheckCircle2, Loader2, Search, ShieldCheck } from 'lucide-react';

const ASSIGNABLE_ROLES = [
  { key: 'member', label: 'Member' },
  { key: 'leader', label: 'Leader' },
  { key: 'church_admin', label: 'Church Admin' },
  { key: 'pastor', label: 'Pastor' },
  { key: 'super_admin', label: 'Super Admin' },
] as const;

interface ManagedUser {
  id: string;
  email: string;
  display_name: string;
  status: string;
  roles: { role_key: string; scope_type: string; scope_id: string | null }[];
}

interface UserManagementClientProps {
  initialUsers: ManagedUser[];
  currentUserId: string;
  loadError: boolean;
}

export function UserManagementClient({
  initialUsers,
  currentUserId,
  loadError,
}: UserManagementClientProps) {
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers);
  const [query, setQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>('member');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [authClient, setAuthClient] = useState<SupabaseClient | null>(null);

  function getClient(): SupabaseClient | null {
    if (authClient) return authClient;
    try {
      const client = createClient();
      setAuthClient(client);
      return client;
    } catch {
      return null;
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.display_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, query]);

  function openAssignDialog(user: ManagedUser) {
    setSelectedUser(user);
    const currentPrimary = user.roles[0]?.role_key ?? 'member';
    setSelectedRole(currentPrimary);
    setError(null);
    setSuccess(null);
    setConfirmOpen(true);
  }

  async function handleAssign() {
    const client = getClient();
    if (!client || !selectedUser) return;

    setSaving(true);
    setError(null);

    try {
      const { error: assignError } = await client.rpc('assign_role', {
        p_target_user: selectedUser.id,
        p_role_key: selectedRole,
        p_scope_type: 'church',
        p_scope_id: null,
      });

      if (assignError) {
        setError(assignError.message);
        return;
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id
            ? { ...u, roles: [{ role_key: selectedRole, scope_type: 'church', scope_id: null }] }
            : u
        )
      );
      setSuccess(`${selectedUser.display_name} now has the ${roleLabel(selectedRole)} role.`);
      setConfirmOpen(false);
    } catch (assignCatch) {
      setError(
        assignCatch instanceof Error
          ? assignCatch.message
          : 'Unable to update the role. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {loadError && (
        <Card>
          <CardContent className="flex items-start gap-2 p-4 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>User accounts could not be loaded. Please refresh the page.</span>
          </CardContent>
        </Card>
      )}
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
            Registered Accounts
          </CardTitle>
          <CardDescription>
            Every role change is validated server-side and recorded in the audit log.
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
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      No accounts match your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium">{u.display_name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.length === 0 ? (
                            <Badge variant="outline">No role</Badge>
                          ) : (
                            u.roles.map((r) => (
                              <Badge key={r.role_key} variant="secondary">
                                {roleLabel(r.role_key)}
                              </Badge>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={u.id === currentUserId}
                          onClick={() => openAssignDialog(u)}
                        >
                          {u.id === currentUserId ? 'Your account' : 'Manage role'}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change role for {selectedUser?.display_name}</DialogTitle>
            <DialogDescription>
              The new role replaces this user&apos;s primary role. This action is confirmed
              server-side and recorded in the audit log with your account and the previous role.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="role-select">New role</Label>
            <Select value={selectedRole} onValueChange={setSelectedRole}>
              <SelectTrigger id="role-select">
                <SelectValue placeholder="Select a role" />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNABLE_ROLES.map((role) => (
                  <SelectItem key={role.key} value={role.key}>
                    {role.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedRole === 'super_admin' && (
              <p className="text-xs text-amber-700">
                Super Admin has complete control of the portal, including the ability to appoint
                other Super Admins. Assign carefully.
              </p>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleAssign} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirm Role Change
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function roleLabel(roleKey: string): string {
  return ASSIGNABLE_ROLES.find((r) => r.key === roleKey)?.label ?? roleKey.replace(/_/g, ' ');
}
