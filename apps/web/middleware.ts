import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { validateRequestSecurity } from '@/lib/request-security';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith('/api/');
  const isAuthApi = pathname.startsWith('/api/auth/');
  const rejected = validateRequestSecurity(req, {
    requireJsonBody: isApi && !isAuthApi,
  });
  if (rejected) {
    return rejected;
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|code-cleanup-logo-a-icon.svg).*)',
  ],
};
