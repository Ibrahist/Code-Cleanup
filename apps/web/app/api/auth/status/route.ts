import { NextResponse } from 'next/server';
import { getCurrentAuthStatus } from '@/lib/auth';
import { validateRequestSecurity } from '@/lib/request-security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;

  const status = await getCurrentAuthStatus();
  return NextResponse.json(status);
}
