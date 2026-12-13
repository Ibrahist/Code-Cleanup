#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const WEB_DIR = path.join(ROOT, 'apps', 'web');
const STAGING_DIR = path.join(WEB_DIR, '.tmp-netlify-export');
const OUT_RELEASES = path.join(ROOT, 'dist-releases');

// Pure-Node CRC32 & ZIP writer (POSIX forward-slash paths for Netlify Drop)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFilesFromRoot(dir) {
  const entries = [];
  const walk = (absDir, relBase) => {
    for (const item of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, item.name);
      const rel = (relBase ? `${relBase}/${item.name}` : item.name).replace(/\\/g, '/');
      if (item.isDirectory()) {
        walk(abs, rel);
      } else {
        entries.push({ abs, rel });
      }
    }
  };
  walk(dir, '');
  return entries;
}

function writeZip(outPath, entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const data = fs.readFileSync(entry.abs);
    const compressed = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const nameBuf = Buffer.from(entry.rel, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([...localParts, ...centralParts, eocd]));
}

function copyRel(relPath) {
  const src = path.join(WEB_DIR, relPath);
  const dest = path.join(STAGING_DIR, relPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required source path: ${src}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

const STATIC_ITEMS = [
  'package.json',
  'postcss.config.mjs',
  'tailwind.config.ts',
  'public',
  'lib/guide-content.ts',
  'lib/utils.ts',
  'components/guide-shell.tsx',
  'components/home-showcase.tsx',
  'components/nav-bar.tsx',
  'components/providers.tsx',
  'components/ui',
  'app/globals.css',
  'app/icon.svg',
  'app/layout.tsx',
  'app/page.tsx',
  'app/guides',
];

const REQUIRED_EXPORT_FILES = [
  'index.html',
  '404.html',
  'guides/quickstart/index.html',
  'guides/cli/index.html',
  'guides/plugins/index.html',
  'guides/safety/index.html',
  'guides/configuration/index.html',
  'code-cleanup-logo-a-icon.svg',
];

try {
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  for (const item of STATIC_ITEMS) {
    copyRel(item);
  }

  // Adjust tsconfig extends path for nested staging directory
  const tsconfig = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'tsconfig.json'), 'utf8'));
  tsconfig.extends = '../../../tsconfig.base.json';
  fs.writeFileSync(
    path.join(STAGING_DIR, 'tsconfig.json'),
    `${JSON.stringify(tsconfig, null, 2)}\n`,
    'utf8',
  );

  // Configure pure static export for Netlify Drop
  fs.writeFileSync(
    path.join(STAGING_DIR, 'next.config.ts'),
    [
      "import type { NextConfig } from 'next';",
      '',
      'const nextConfig: NextConfig = {',
      "  output: 'export',",
      '  trailingSlash: true,',
      '  images: {',
      '    unoptimized: true,',
      '  },',
      '  eslint: {',
      '    ignoreDuringBuilds: true,',
      '  },',
      '};',
      '',
      'export default nextConfig;',
      '',
    ].join('\n'),
    'utf8',
  );

  const nextBin = path.join(WEB_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
  const build = spawnSync(process.execPath, [nextBin, 'build'], {
    cwd: STAGING_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });

  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }

  const exportDir = path.join(STAGING_DIR, 'out');
  for (const reqFile of REQUIRED_EXPORT_FILES) {
    const abs = path.join(exportDir, reqFile);
    if (!fs.existsSync(abs)) {
      throw new Error(`Expected static export file missing: ${reqFile}`);
    }
  }

  // Add Netlify security & asset cache headers
  fs.writeFileSync(
    path.join(exportDir, '_headers'),
    [
      '/*',
      '  X-Frame-Options: DENY',
      '  X-Content-Type-Options: nosniff',
      '  Referrer-Policy: strict-origin-when-cross-origin',
      '',
      '/_next/static/*',
      '  Cache-Control: public, max-age=31536000, immutable',
      '',
    ].join('\n'),
    'utf8',
  );

  const entries = collectFilesFromRoot(exportDir);
  const zipPath = path.join(OUT_RELEASES, 'code-cleanup-netlify.zip');
  writeZip(zipPath, entries);

  const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log(
    `Created ${path.relative(ROOT, zipPath)} (${entries.length} files, ${sizeKb} KB) — ready for Netlify Drop.`,
  );
} finally {
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
}
