import { getEnv } from './env.js';

export async function getAuthHandlers() {
  const NextAuth = (await import('next-auth')).default;
  const GitHub = (await import('next-auth/providers/github')).default;
  const env = getEnv();
  return NextAuth({
    secret: env.AUTH_SECRET || 'local-dev-placeholder-secret-change-in-hosted',
    providers:
      env.CODE_CLEANUP_MODE === 'hosted' && env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET
        ? [
            GitHub({
              clientId: env.AUTH_GITHUB_ID,
              clientSecret: env.AUTH_GITHUB_SECRET,
            }),
          ]
        : [],
    trustHost: true,
  });
}

export async function isAuthorizedRequest(): Promise<boolean> {
  if (getEnv().CODE_CLEANUP_MODE === 'local') {
    return true;
  }
  const { auth } = await getAuthHandlers();
  const session = await auth();
  return Boolean(session?.user);
}
