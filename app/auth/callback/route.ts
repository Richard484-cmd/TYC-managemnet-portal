import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const ROLE_PRIORITY_DASHBOARDS: { role: string; path: string }[] = [
  { role: 'super_admin', path: '/super-admin/dashboard' },
  { role: 'pastor', path: '/pastor/dashboard' },
  { role: 'church_admin', path: '/admin/church/dashboard' },
  { role: 'leader', path: '/leader/dashboard' },
  { role: 'member', path: '/member/dashboard' },
];

export function dashboardForRoles(roles: string[]): string {
  for (const entry of ROLE_PRIORITY_DASHBOARDS) {
    if (roles.includes(entry.role)) return entry.path;
  }
  return '/member/dashboard';
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = requestUrl.searchParams.get('next');

  if (code) {
    const supabase = createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (next && next.startsWith('/')) {
        return NextResponse.redirect(new URL(next, request.url));
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        if (!user.email_confirmed_at && !user.phone_confirmed_at) {
          return NextResponse.redirect(new URL('/verify-email', request.url));
        }

        const { data: roleData } = await supabase
          .from('role_assignments')
          .select('role_key')
          .eq('user_id', user.id)
          .is('revoked_at', null);

        const roles = (roleData ?? []).map((r) => r.role_key as string);
        return NextResponse.redirect(new URL(dashboardForRoles(roles), request.url));
      }

      return NextResponse.redirect(new URL('/member/dashboard', request.url));
    }
  }

  return NextResponse.redirect(new URL('/login?error=auth_callback_failed', request.url));
}
