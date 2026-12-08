import { NextResponse } from 'next/server';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end !== -1 ? trimmed.slice(0, end + 1) : trimmed;
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx !== -1 ? trimmed.slice(0, colonIdx) : trimmed;
}

function getAllowedHosts(): string[] {
  const raw = process.env.ALLOWED_HOSTS ?? '';
  return raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowedHost(hostname: string, mode: string, allowedHosts: string[]): boolean {
  if (!hostname) return false;
  if (allowedHosts.includes(hostname)) return true;
  if (mode === 'local') {
    return LOOPBACK_HOSTS.has(hostname);
  }
  // In hosted mode: allow configured ALLOWED_HOSTS, or allow any host if ALLOWED_HOSTS is unset
  // (loopback is always allowed for container healthchecks)
  if (allowedHosts.length === 0) return true;
  return LOOPBACK_HOSTS.has(hostname);
}

export interface RequestSecurityOptions {
  requireJsonBody?: boolean;
}

/**
 * Validate Host, Origin, Sec-Fetch-Site, and Content-Type to prevent CSRF and DNS rebinding.
 * Edge-runtime safe (no Node built-ins).
 */
export function validateRequestSecurity(
  req: Request,
  options: RequestSecurityOptions = {},
): NextResponse | null {
  const mode = process.env.CODE_CLEANUP_MODE === 'hosted' ? 'hosted' : 'local';
  const allowedHosts = getAllowedHosts();

  let urlHost = '';
  try {
    urlHost = new URL(req.url).host.toLowerCase();
  } catch {
    // ignore invalid URL
  }

  const hostHeader = req.headers.get('host')?.trim().toLowerCase() ?? '';
  const effectiveHost = hostHeader || urlHost;
  const effectiveHostname = parseHostname(effectiveHost);

  if (!isAllowedHost(effectiveHostname, mode, allowedHosts)) {
    return NextResponse.json({ error: 'Forbidden host header' }, { status: 403 });
  }

  const method = req.method.toUpperCase();
  const originHeader = req.headers.get('origin');
  if (originHeader !== null) {
    let originUrl: URL;
    try {
      originUrl = new URL(originHeader);
    } catch {
      return NextResponse.json({ error: 'Forbidden origin header' }, { status: 403 });
    }
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Forbidden origin protocol' }, { status: 403 });
    }
    const originHost = originUrl.host.toLowerCase();
    const originHostname = parseHostname(originHost);
    if (!isAllowedHost(originHostname, mode, allowedHosts) || originHost !== effectiveHost) {
      return NextResponse.json({ error: 'Forbidden cross-site origin' }, { status: 403 });
    }
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (STATE_CHANGING_METHODS.has(method) && secFetchSite === 'cross-site') {
    return NextResponse.json({ error: 'Cross-site requests are forbidden' }, { status: 403 });
  }

  if (options.requireJsonBody && STATE_CHANGING_METHODS.has(method)) {
    const contentType = (req.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
    if (contentType !== 'application/json') {
      return NextResponse.json(
        { error: 'Content-Type must be application/json' },
        { status: 415 },
      );
    }
  }

  return null;
}
