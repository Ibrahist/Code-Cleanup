import crypto from 'node:crypto';
import { getEnv } from './env.js';

let ephemeralLocalSecret: string | null = null;

function getEphemeralLocalSecret(): string {
  if (!ephemeralLocalSecret) {
    ephemeralLocalSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralLocalSecret;
}

export interface AuthUserIdentity {
  email?: string | null;
  name?: string | null;
  login?: string | null;
}

/**
 * Check whether an authenticated user is on the AUTH_ALLOWED_USERS allow-list.
 * Denies by default when the allow-list is empty.
 */
export function isUserAllowed(
  user: AuthUserIdentity | null | undefined,
  allowedUsers: string[],
): boolean {
  if (!user || allowedUsers.length === 0) {
    return false;
  }
  const normalized = new Set(allowedUsers.map((u) => u.trim().toLowerCase()).filter(Boolean));
  if (normalized.size === 0) return false;

  const login = user.login?.trim().toLowerCase();
  if (login && normalized.has(login)) return true;

  const email = user.email?.trim().toLowerCase();
  if (email && normalized.has(email)) return true;

  return false;
}

export async function getAuthHandlers() {
  const NextAuth = (await import('next-auth')).default;
  const GitHub = (await import('next-auth/providers/github')).default;
  const env = getEnv();

  if (env.CODE_CLEANUP_MODE === 'hosted') {
    if (!env.AUTH_SECRET || !env.AUTH_GITHUB_ID || !env.AUTH_GITHUB_SECRET) {
      throw new Error(
        'Hosted mode requires AUTH_SECRET, AUTH_GITHUB_ID, and AUTH_GITHUB_SECRET.',
      );
    }
  }

  return NextAuth({
    secret:
      env.CODE_CLEANUP_MODE === 'hosted'
        ? env.AUTH_SECRET!
        : env.AUTH_SECRET || getEphemeralLocalSecret(),
    providers:
      env.CODE_CLEANUP_MODE === 'hosted'
        ? [
            GitHub({
              clientId: env.AUTH_GITHUB_ID!,
              clientSecret: env.AUTH_GITHUB_SECRET!,
            }),
          ]
        : [],
    callbacks: {
      signIn({ user, profile }) {
        if (env.CODE_CLEANUP_MODE !== 'hosted') return true;
        const login =
          profile && typeof (profile as { login?: unknown }).login === 'string'
            ? (profile as { login: string }).login
            : null;
        return isUserAllowed({ email: user?.email, login }, env.allowedAuthUsers);
      },
      jwt({ token, profile }) {
        if (profile && typeof (profile as { login?: unknown }).login === 'string') {
          (token as { githubLogin?: string }).githubLogin = (profile as { login: string }).login;
        }
        return token;
      },
      session({ session, token }) {
        const githubLogin = (token as { githubLogin?: string }).githubLogin;
        if (session.user && githubLogin) {
          (session.user as AuthUserIdentity).login = githubLogin;
        }
        return session;
      },
    },
    trustHost: true,
  });
}

export async function getCurrentAuthStatus(): Promise<{
  mode: 'local' | 'hosted';
  authenticated: boolean;
  authorized: boolean;
  user: AuthUserIdentity | null;
}> {
  const env = getEnv();
  if (env.CODE_CLEANUP_MODE === 'local') {
    return { mode: 'local', authenticated: true, authorized: true, user: null };
  }
  const { auth } = await getAuthHandlers();
  const session = await auth();
  const user = (session?.user as AuthUserIdentity | undefined) ?? null;
  const authenticated = Boolean(user);
  const authorized = isUserAllowed(user, env.allowedAuthUsers);
  return {
    mode: 'hosted',
    authenticated,
    authorized,
    user: user ? { name: user.name ?? null, email: user.email ?? null, login: user.login ?? null } : null,
  };
}

export async function isAuthorizedRequest(): Promise<boolean> {
  const env = getEnv();
  if (env.CODE_CLEANUP_MODE === 'local') {
    return true;
  }
  const { auth } = await getAuthHandlers();
  const session = await auth();
  return isUserAllowed(session?.user as AuthUserIdentity | undefined, env.allowedAuthUsers);
}
