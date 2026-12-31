// Runs the real app in self-test mode with a throwaway data folder.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let status = 0;
for (const part of ['core', 'ui']) {
  const dir = mkdtempSync(join(tmpdir(), 'thronebound-selftest-'));
  const args = ['.'];
  if (process.platform === 'linux') args.push('--no-sandbox');
  console.log(`\n=== self test: ${part} ===`);
  const r = spawnSync(require('electron'), args, {
    stdio: 'inherit',
    env: { ...process.env, THRONEBOUND_SELFTEST: '1', THRONEBOUND_SELFTEST_PART: part, THRONEBOUND_USER_DATA: dir },
  });
  rmSync(dir, { recursive: true, force: true });
  status ||= r.status ?? 1;
}
process.exit(status);
