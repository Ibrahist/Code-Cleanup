// generated, do not edit
import path from 'node:path';

export const PLUGIN_NAME = 'code-cleanup';
export const PLUGIN_VERSION = '0.1.0';
const RUN_SCAN_SCRIPT = path.resolve(import.meta.dirname, '../skills/code-cleanup/scripts/run-scan.mjs');

export const CODE_CLEANUP_COMMANDS = {
  full: `node "${RUN_SCAN_SCRIPT}" --project . --apply-safe --report CLEANUP_REPORT.md`,
  scan: `node "${RUN_SCAN_SCRIPT}" --project . --dry-run --report CLEANUP_REPORT.md`,
} as const;

export default function codeCleanupPlugin() {
  return {
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    commands: CODE_CLEANUP_COMMANDS,
  };
}
