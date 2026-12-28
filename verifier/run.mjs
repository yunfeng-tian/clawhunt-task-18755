#!/usr/bin/env node
/**
 * Verifier orchestrator for the task "工单管理系统：标签体系 + 组合筛选 + 批量改状态与操作历史".
 *
 * Usage:
 *   node verifier/run.mjs --mode baseline [--target ../workspace]     # initial workspace: REG pass, NEW fail
 *   node verifier/run.mjs --mode solution [--target ../workspace]     # reference solution: everything passes
 *   node verifier/run.mjs --mode submission [--target <dir>]          # a solver's delivery: everything passes
 *
 * Options:
 *   --skip-ui        only run the backend API suite
 *   --skip-api       only run the Angular UI suite
 *   --json <file>    also write the machine-readable result
 *
 * Prerequisites: <target>/backend and <target>/frontend have their dependencies installed
 * (npm ci in each directory). The script builds the backend, starts it on a free port with a
 * fresh SQLite file, runs the black-box API suite, then runs the Angular UI suite (the UI
 * spec is copied into <target>/frontend/src/app/__verifier__/ for the run and removed after).
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);

const mode = opt('mode', 'solution');
const target = resolve(process.cwd(), opt('target', join(here, '..', 'workspace')));
const jsonOut = opt('json', null);
const skipUi = flag('skip-ui');
const skipApi = flag('skip-api');

const backendDir = join(target, 'backend');
const frontendDir = join(target, 'frontend');

function run(cmd, cmdArgs, opts = {}) {
  const res = spawnSync(cmd, cmdArgs, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '', error: res.error };
}

function stripAnsi(s) {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/\u001b\[[0-9;]*m/g, '');
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolvePort(port));
    });
  });
}

async function waitForHealth(url, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const results = []; // { name, ok, group: 'api'|'ui' }

function addResult(name, ok, group) {
  results.push({ name, ok, group });
}

function classify(name) {
  if (name.startsWith('REG ') || name.startsWith('UI-REG')) return 'reg';
  if (name.startsWith('NEW ') || name.startsWith('UI-NEW')) return 'new';
  return 'other';
}

// ---------------------------------------------------------------- backend API suite
async function runApiSuite() {
  console.log('== build backend');
  const build = run('npm', ['run', 'build'], { cwd: backendDir });
  if (build.status !== 0) {
    console.error(stripAnsi(build.stdout).slice(-2000));
    console.error(stripAnsi(build.stderr).slice(-2000));
    addResult('BUILD backend', false, 'api');
    return;
  }

  const mainJs = join(backendDir, 'dist', 'main.js');
  if (!existsSync(mainJs)) {
    console.error('backend build did not produce dist/main.js');
    addResult('BUILD backend', false, 'api');
    return;
  }

  const port = await freePort();
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ticket-verifier-')), 'verifier.sqlite');
  console.log(`== start backend on 127.0.0.1:${port} (db: ${dbPath})`);
  const server = spawn(process.execPath, [mainJs], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port), DB_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (d) => process.stderr.write('[backend] ' + d));

  try {
    const healthy = await waitForHealth(`http://127.0.0.1:${port}/api/health`);
    if (!healthy) {
      addResult('START backend', false, 'api');
      return;
    }
    console.log('== run API suite (node:test, black-box HTTP)');
    const t = run(process.execPath, ['--test', '--test-reporter=tap', join(here, 'api.test.mjs')], {
      env: { ...process.env, BASE_URL: `http://127.0.0.1:${port}/api` },
      cwd: here,
      shell: false,
    });
    const txt = stripAnsi(t.stdout) + '\n' + stripAnsi(t.stderr);
    let matched = 0;
    for (const line of txt.split(/\r?\n/)) {
      const m = /^(ok|not ok) (\d+) - (.+?)\s*$/.exec(line);
      if (m) {
        matched += 1;
        addResult(m[3], m[1] === 'ok', 'api');
      }
    }
    if (matched === 0) {
      console.error(txt.slice(-3000));
      addResult('API suite produced no results', false, 'api');
    }
  } finally {
    server.kill();
  }
}

// ---------------------------------------------------------------- Angular UI suite
function runUiSuite() {
  const specSrc = join(here, 'ui', 'verifier.spec.ts');
  const destDir = join(frontendDir, 'src', 'app', '__verifier__');
  const destFile = join(destDir, 'verifier.spec.ts');
  mkdirSync(destDir, { recursive: true });
  copyFileSync(specSrc, destFile);
  try {
    console.log('== run UI suite (ng test --watch=false, vitest + jsdom)');
    const r = run('npx', ['ng', 'test', '--watch=false'], {
      cwd: frontendDir,
      env: { ...process.env, CI: '1' },
    });
    const txt = stripAnsi(r.stdout) + '\n' + stripAnsi(r.stderr);
    for (const line of txt.split(/\r?\n/)) {
      const m = /\[VERIFIER\] (PASS|FAIL) (.+?)(?: :: .*)?$/.exec(line.trim());
      if (m) addResult(m[2].trim(), m[1] === 'PASS', 'ui');
    }
    if (r.status !== 0 && !txt.includes('[VERIFIER]')) {
      console.error(txt.slice(-4000));
      addResult('UI suite did not run (see output above)', false, 'ui');
    }
  } finally {
    rmSync(destDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- main
console.log(`verifier: mode=${mode} target=${target}`);
if (!existsSync(join(backendDir, 'node_modules'))) {
  console.error(`missing ${join(backendDir, 'node_modules')} — run "npm ci" in ${backendDir} first`);
  process.exit(2);
}
if (!existsSync(join(frontendDir, 'node_modules'))) {
  console.error(`missing ${join(frontendDir, 'node_modules')} — run "npm ci" in ${frontendDir} first`);
  process.exit(2);
}

if (!skipApi) await runApiSuite();
if (!skipUi) runUiSuite();

console.log('\n== results');
for (const r of results) {
  console.log(`  [${r.ok ? 'PASS' : 'FAIL'}] (${classify(r.name)}) ${r.name}`);
}

const reg = results.filter((r) => classify(r.name) === 'reg');
const nw = results.filter((r) => classify(r.name) === 'new');
const regFail = reg.filter((r) => !r.ok);
const newPass = nw.filter((r) => r.ok);
const newFail = nw.filter((r) => !r.ok);

let verdict = false;
let verdictText = '';
if (mode === 'baseline') {
  verdict = reg.length > 0 && nw.length > 0 && regFail.length === 0 && newPass.length === 0;
  verdictText = `baseline expectation: REG all pass (${reg.length - regFail.length}/${reg.length}), NEW all fail (${newFail.length}/${nw.length})`;
} else {
  verdict = reg.length > 0 && nw.length > 0 && regFail.length === 0 && newFail.length === 0;
  verdictText = `solution/submission expectation: all tests pass (${results.filter((r) => r.ok).length}/${results.length})`;
}

console.log(`\nREG: ${reg.length - regFail.length}/${reg.length} pass | NEW: ${newPass.length}/${nw.length} pass`);
console.log(`${verdict ? 'VERDICT: OK' : 'VERDICT: NOT MET'} — ${verdictText}`);

if (jsonOut) {
  writeFileSync(
    jsonOut,
    JSON.stringify({ mode, target, verdict, verdictText, results }, null, 2),
    'utf8',
  );
}
process.exit(verdict ? 0 : 1);
