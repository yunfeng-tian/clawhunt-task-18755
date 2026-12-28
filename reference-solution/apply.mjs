#!/usr/bin/env node
/**
 * Apply the reference-solution patches to a workspace directory.
 *
 *   node reference-solution/apply.mjs [--target ../workspace]
 *
 * The patches are unified diffs rooted at "workspace/...", so they are applied with
 * `git apply -p2` from inside the target workspace directory (git is used only as a
 * patch tool; the target does not need to be a git repository).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const i = args.indexOf('--target');
const target = resolve(process.cwd(), i >= 0 && args[i + 1] ? args[i + 1] : join(here, '..', 'workspace'));

const patches = [join(here, 'patches', 'backend.patch'), join(here, 'patches', 'frontend.patch')];

if (!existsSync(target)) {
  console.error(`target workspace not found: ${target}`);
  process.exit(2);
}

for (const patch of patches) {
  const check = spawnSync('git', ['apply', '--check', '-p2', '--ignore-whitespace', patch], { cwd: target, encoding: 'utf8' });
  if (check.status !== 0) {
    console.error(`patch does not apply cleanly: ${patch}\n${check.stderr}`);
    process.exit(1);
  }
  const apply = spawnSync('git', ['apply', '-p2', '--ignore-whitespace', patch], { cwd: target, encoding: 'utf8' });
  if (apply.status !== 0) {
    console.error(`failed to apply ${patch}\n${apply.stderr}`);
    process.exit(1);
  }
  console.log(`applied ${patch}`);
}
console.log('reference solution applied to', target);
