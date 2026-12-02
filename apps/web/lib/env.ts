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
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema> & {
  resolvedAllowedRoot: string;
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.parse(process.env);
  const defaultRoot = path.resolve(process.cwd(), '..', '..', 'samples');
  const resolvedAllowedRoot = parsed.ALLOWED_SCAN_ROOT
    ? path.resolve(parsed.ALLOWED_SCAN_ROOT)
    : defaultRoot;

  cachedEnv = {
    ...parsed,
    resolvedAllowedRoot,
  };
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
