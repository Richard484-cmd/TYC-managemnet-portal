import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Route areas and which canonical role (at minimum) may enter them.
// A user's highest-priority active role must be in the allowed list.
const AREA_ROLES: { prefix: string; roles: string[] }[] = [
  { prefix: '/super-admin', roles: ['super_admin'] },
  { prefix: '/pastor', roles: ['super_admin', 'pastor'] },
  { prefix: '/admin', roles: ['super_admin', 'pastor', 'church_admin'] },
  { prefix: '/leader', roles: ['super_admin', 'pastor', 'church_admin', 'leader'] },
  { prefix: '/member', roles: ['super_admin', 'pastor', 'church_admin', 'leader', 'member'] },
];

const ROLE_PRIORITY = ['super_admin', 'pastor', 'church_admin', 'leader', 'member'];

function primaryRoleOf(roles: string[]): string | null {
  for (const role of ROLE_PRIORITY) {
    if (roles.includes(role)) return role;
  }
  return null;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  let user = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  } catch {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;

  const area = AREA_ROLES.find((a) => pathname === a.prefix || pathname.startsWith(a.prefix + '/'));

  if (area) {
    if (!user) {
      return NextResponse.redirect(
        new URL('/login?redirect=' + encodeURIComponent(pathname), request.url)
      );
    }

    if (!user.email_confirmed_at && !user.phone_confirmed_at) {
      return NextResponse.redirect(new URL('/verify-email', request.url));
    }

    let roles: string[] = [];
    try {
      const { data: roleData } = await supabase
        .from('role_assignments')
        .select('role_key')
        .eq('user_id', user.id)
        .is('revoked_at', null);
      roles = (roleData ?? []).map((r) => r.role_key as string);
    } catch {
      return NextResponse.redirect(new URL('/unauthorized', request.url));
    }

    const primary = primaryRoleOf(roles);
    if (!primary || !area.roles.includes(primary)) {
      return NextResponse.redirect(new URL('/unauthorized', request.url));
    }
  }

  return supabaseResponse;
}
