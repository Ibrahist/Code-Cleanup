import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { checkDbHealth } from '@/lib/db';

function getAppVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version ?? '0.1.0';
  } catch {
    return '0.1.0';
  }
}

export async function GET() {
  const dbOk = checkDbHealth();
  const payload = {
    status: dbOk ? 'ok' : 'degraded',
    version: getAppVersion(),
    db: dbOk ? 'connected' : 'error',
  };
  return NextResponse.json(payload, { status: dbOk ? 200 : 503 });
}
