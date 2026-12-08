#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

function run(cmd, args) {
  const bin = process.platform === 'win32' && cmd === 'pnpm' ? 'pnpm.cmd' : cmd;
  const res = spawnSync(bin, args, {
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

// When NPM_TOKEN is configured, publish packages via Changesets (which also creates git tags).
// Otherwise, create Changesets git tags directly so changesets/action detects `published=true`
// and attaches the packaged skill/plugin release archives to the GitHub Release.
if (process.env.NPM_TOKEN && process.env.NPM_TOKEN.trim().length > 0) {
  run('pnpm', ['changeset', 'publish']);
} else {
  run('pnpm', ['changeset', 'tag']);
}
