import { requireUser } from '@/lib/auth/session';
import { memberNavItems } from '@/lib/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { PageHeader } from '@/components/ui/page-header';
import { createClient } from '@/lib/supabase/server';
import { ProfileSettingsForm } from '@/components/member/profile-settings-form';
import type { RoleAssignment } from '@/lib/auth/constants';

export const dynamic = 'force-dynamic';

export default async function MemberProfilePage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('email, full_name')
    .eq('id', user.id)
    .maybeSingle();

  const { data: roles } = await supabase
    .from('role_assignments')
    .select('id, user_id, role_key, scope_type, scope_id, granted_at, revoked_at')
    .eq('user_id', user.id)
    .is('revoked_at', null);

  return (
    <AppShell items={memberNavItems} label="Member Portal" user={user} isAdmin={false}>
      <div className="space-y-6">
        <PageHeader title="Profile Settings" description="View and edit your personal details" />
        <ProfileSettingsForm
          initialEmail={profile?.email ?? user.email}
          initialFullName={profile?.full_name ?? user.display_name}
          fallbackRoles={(roles as RoleAssignment[] | null) ?? []}
          loadError={Boolean(error) || !profile}
        />
      </div>
    </AppShell>
  );
}
