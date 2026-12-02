// generated, do not edit
export const PLUGIN_NAME = 'code-cleanup';
export const PLUGIN_VERSION = '0.1.0';

export const CODE_CLEANUP_COMMANDS = {
  full: 'node skill/code-cleanup/scripts/run-scan.mjs --project . --apply-safe --report CLEANUP_REPORT.md',
  scan: 'node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md',
} as const;

export default function codeCleanupPlugin() {
  return {
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    commands: CODE_CLEANUP_COMMANDS,
  };
}
