import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  CODE_CLEANUP_MODE: z.enum(['local', 'hosted']).default('local'),
  ALLOWED_SCAN_ROOT: z.string().optional(),
  DATABASE_URL: z.string().default('./data/code-cleanup.db'),
  MAX_CONCURRENT_SCANS: z.coerce.number().int().min(1).max(16).default(2),
  SCAN_SANDBOX_MODE: z.enum(['host', 'docker']).default('host'),
  SCAN_SANDBOX_IMAGE: z.string().default('code-cleanup-sandbox:latest'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-4-20250514'),
  AUTH_SECRET: z.string().optional(),
  AUTH_GITHUB_ID: z.string().optional(),
  AUTH_GITHUB_SECRET: z.string().optional(),
  AUTH_ALLOWED_USERS: z.string().optional(),
  ALLOWED_HOSTS: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema> & {
  resolvedAllowedRoot: string;
  allowedAuthUsers: string[];
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.parse(process.env);

  if (parsed.CODE_CLEANUP_MODE === 'hosted') {
    const secret = parsed.AUTH_SECRET?.trim() ?? '';
    if (secret.length < 16 || /placeholder|change-in-hosted/i.test(secret)) {
      throw new Error(
        'Hosted mode (CODE_CLEANUP_MODE=hosted) requires a strong AUTH_SECRET (>= 16 characters). Refusing to start.',
      );
    }
    if (!parsed.AUTH_GITHUB_ID?.trim() || !parsed.AUTH_GITHUB_SECRET?.trim()) {
      throw new Error(
        'Hosted mode (CODE_CLEANUP_MODE=hosted) requires AUTH_GITHUB_ID and AUTH_GITHUB_SECRET to be configured. Refusing to start.',
      );
    }
  }

  const defaultRoot = path.resolve(process.cwd(), '..', '..', 'samples');
  const resolvedAllowedRoot = parsed.ALLOWED_SCAN_ROOT
    ? path.resolve(parsed.ALLOWED_SCAN_ROOT)
    : defaultRoot;

  const allowedAuthUsers = (parsed.AUTH_ALLOWED_USERS ?? '')
    .split(',')
    .map((u) => u.trim().toLowerCase())
    .filter(Boolean);

  cachedEnv = {
    ...parsed,
    resolvedAllowedRoot,
    allowedAuthUsers,
  };
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
