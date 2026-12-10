import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { BootstrapSuperAdminForm } from '@/components/admin/bootstrap-super-admin-form';
import { ChurchLogo } from '@/components/branding/church-logo';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Super Admin Setup | TYC Management Portal',
};

export default async function SuperAdminSetupPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login?redirect=/super-admin-setup');

  if (!user.email_confirmed_at && !user.phone_confirmed_at) {
    redirect('/verify-email');
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 px-4 py-12">
      <div className="mb-8 flex flex-col items-center gap-3">
        <ChurchLogo className="text-foreground" showTagline />
        <p className="text-sm font-medium text-muted-foreground">
          The Youth Church of the Epiphany
        </p>
      </div>
      <BootstrapSuperAdminForm />
    </div>
  );
}
