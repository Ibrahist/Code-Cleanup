export interface DockerSandboxParams {
  projectPath: string;
  image: string;
  dryRun: boolean;
  skipBaseline: boolean;
  configOverrides?: Record<string, unknown>;
}

/**
 * Build `docker run` arguments for an isolated offline sandbox scan,
 * forwarding saved CleanupConfig overrides via `--config-json`.
 */
export function buildDockerSandboxArgs(params: DockerSandboxParams): string[] {
  const args = [
    'run',
    '--rm',
    '--network',
    'none',
    '--memory',
    '1g',
    '--cpus',
    '1',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=256m',
    '-v',
    `${params.projectPath}:/workspace:ro`,
    params.image,
    'node',
    '/app/skill/code-cleanup/scripts/run-scan.mjs',
    '--project',
    '/workspace',
    '--json',
    ...(params.dryRun ? ['--dry-run'] : []),
    ...(params.skipBaseline ? ['--skip-baseline'] : []),
  ];

  if (params.configOverrides && Object.keys(params.configOverrides).length > 0) {
    args.push('--config-json', JSON.stringify(params.configOverrides));
  }

  return args;
}
