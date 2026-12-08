import fs from 'node:fs';
import { applySafeFixes, type ApplyFixesOptions } from '@code-cleanup/scanner';

function main(): void {
  const raw = fs.readFileSync(0, 'utf8');
  const options = JSON.parse(raw) as ApplyFixesOptions;
  const result = applySafeFixes(options);
  process.stdout.write(JSON.stringify(result));
}

main();
