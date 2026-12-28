#!/usr/bin/env node
/**
 * Verifier orchestrator for the task "工单管理系统：标签体系 + 组合筛选 + 批量改状态与操作历史".
 *
 * Usage:
 *   node verifier/run.mjs --mode baseline   [--target ../workspace]   # initial workspace: REG pass, NEW fail
 *   node verifier/run.mjs --mode solution   [--target ../workspace]   # reference solution: all tests pass
 *   node verifier/run.mjs --mode submission [--target <workspace>]    # a solver's delivery: all tests pass
 *
 * Options:
 *   --skip-api       only run the Angular UI suite  (PARTIAL run — never counts as acceptance, exit code 3)
 *   --skip-ui        only run the backend API suite (PARTIAL run — never counts as acceptance, exit code 3)
 *   --json <file>    also write the machine-readable result
 *   --target <dir>   workspace directory (default: ../workspace relative to this script; relative paths are
 *                    resolved against the current working directory)
 *
 * Exit codes:
 *   0  full run, verdict OK
 *   1  full run, verdict NOT MET
 *   2  preconditions missing (node_modules etc.) or bad arguments
 *   3  partial run (--skip-api / --skip-ui): NOT a complete acceptance run
 *
 * Fail-closed guarantees (see verifier/lib.mjs evaluate()):
 *   - backend build failure / backend not starting / backend dying during the suite => infrastructure
 *     failure => verdict NOT MET (never a pass);
 *   - every child process result is checked: exit code, kill signal, spawn error — in solution/submission
 *     mode all runners must exit 0, in baseline mode they must exit 1 (the normal "tests failed" code);
 *     a runner that crashes (exit code other than the expected one, or killed by a signal) is NOT MET even
 *     when every test already printed PASS;
 *   - API TAP output must carry the plan line 1..N and a summary (# tests / # pass / # fail / cancelled /
 *     skipped / todo) that is consistent with the parsed results and with verifier/manifest.json;
 *   - the vitest summary of the UI run must match (verifier UI results + the workspace's own frontend
 *     unit tests that actually passed); the workspace's own unit tests are also run separately and must
 *     pass (backend via vitest --reporter=json, frontend via ng test before the verifier spec is copied in).
 *     The shipped unit tests listed in manifest.unit.tests must exist and pass; a solver may ADD own unit
 *     tests, and those must pass too (they never cause a rejection just for existing);
 *   - test names, groups and counts must match verifier/manifest.json exactly (no missing, no duplicates,
 *     no unexpected tests, no skipped/cancelled tests);
 *   - baseline mode requires every REG test to pass and every NEW test to fail with an assertion-style
 *     failure (infrastructure failures are rejected);
 *   - partial runs are reported as PARTIAL and exit with code 3.
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { evaluate, parseTap, parseUiOutput, parseVitestFileTests, parseVitestSummary, stripAnsi } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);

const mode = opt('mode', 'solution');
if (!['baseline', 'solution', 'submission'].includes(mode)) {
  console.error(`unknown --mode "${mode}" (expected baseline | solution | submission)`);
  process.exit(2);
}
const target = resolve(process.cwd(), opt('target', join(here, '..', 'workspace')));
const jsonOut = opt('json', null);
const skipApi = flag('skip-api');
const skipUi = flag('skip-ui');

const backendDir = join(target, 'backend');
const frontendDir = join(target, 'frontend');

const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));

function run(cmd, cmdArgs, opts = {}) {
  const res = spawnSync(cmd, cmdArgs, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
  return {
    status: res.status,
    signal: res.signal ?? null,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    error: res.error ? String(res.error.message ?? res.error) : null,
  };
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

async function waitForHealth(url, timeoutMs = 60000, isDead = () => false) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (isDead()) return false;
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

// ---------------------------------------------------------------- workspace unit tests
function runUnitSuite(infra) {
  console.log('== existing workspace unit tests (backend vitest + frontend ng test)');
  const results = [];

  // --- backend: vitest --reporter=json
  const tmp = mkdtempSync(join(tmpdir(), 'verifier-unit-'));
  const jsonFile = join(tmp, 'vitest.json');
  const be = run('npx', ['vitest', 'run', '--reporter=json', `--outputFile=${jsonFile}`], { cwd: backendDir });
  let beParsed = null;
  if (existsSync(jsonFile)) {
    try {
      beParsed = JSON.parse(readFileSync(jsonFile, 'utf8'));
    } catch (e) {
      infra.push(`backend unit test JSON could not be parsed (${e.message})`);
    }
  } else {
    infra.push(`backend unit tests produced no JSON report (exit code ${be.status})`);
  }
  rmSync(tmp, { recursive: true, force: true });
  if (beParsed) {
    for (const tr of beParsed.testResults ?? []) {
      for (const a of tr.assertionResults ?? []) {
        const passed = a.status === 'passed';
        const skipped = a.status === 'skipped' || a.status === 'pending' || a.status === 'todo';
        results.push({
          name: `UNIT-BACKEND ${a.title}`,
          ok: passed,
          skipped,
          failureKind: passed ? null : 'assertion',
        });
      }
    }
  }
  if (be.status !== 0) infra.push(`backend unit test runner exited with code ${be.status}`);
  if (be.signal) infra.push(`backend unit test runner killed by signal ${be.signal}`);

  // --- frontend: ng test with only the workspace's own specs (verifier spec is copied in later).
  // A solver may add extra *.spec.ts files: they must pass, and the shipped app.spec.ts must still
  // exist with its original tests.
  const fe = run('npx', ['ng', 'test', '--watch=false'], { cwd: frontendDir, env: { ...process.env, CI: '1' } });
  const feRaw = stripAnsi(fe.stdout) + '\n' + stripAnsi(fe.stderr);
  const feSummary = parseVitestSummary(feRaw);
  const feFiles = parseVitestFileTests(feRaw);
  const expectFe = manifest.unit.frontendCount;
  const shippedSpec = manifest.unit.frontendSpec;
  const shippedSpecTests = Object.entries(feFiles)
    .filter(([file]) => file.endsWith(shippedSpec))
    .reduce((n, [, count]) => n + count, 0);
  const feTotal = feSummary.tests?.total ?? 0;
  const fePassed = feSummary.tests?.passed ?? 0;
  const feOk =
    fe.status === 0 &&
    !!feSummary.tests &&
    feTotal >= expectFe &&
    fePassed === feTotal &&
    (feSummary.tests.failed ?? 0) === 0 &&
    (feSummary.tests.skipped ?? 0) === 0 &&
    (feSummary.tests.todo ?? 0) === 0 &&
    shippedSpecTests >= expectFe;
  if (!feOk) {
    infra.push(
      `frontend existing unit tests: expected ${expectFe} shipped tests in ${shippedSpec} to pass ` +
        `(saw ${shippedSpecTests}), summary=${JSON.stringify(feSummary.tests)} (exit code ${fe.status})`,
    );
  }
  results.push({ name: 'UNIT-FRONTEND existing unit tests', ok: feOk, skipped: false, failureKind: feOk ? null : 'assertion' });

  // Number of workspace frontend tests that actually passed (used to check the UI vitest summary,
  // so that a solver's additional passing specs are accepted).
  const frontendTests = feOk ? fePassed : Math.max(feTotal, 0);
  return { results, frontendTests };
}

// ---------------------------------------------------------------- backend API suite
async function runApiSuite(infra) {
  console.log('== build backend');
  const build = run('npm', ['run', 'build'], { cwd: backendDir });
  if (build.status !== 0) {
    console.error(stripAnsi(build.stdout).slice(-2000));
    console.error(stripAnsi(build.stderr).slice(-2000));
    infra.push(`backend build failed (exit code ${build.status})`);
    return null;
  }
  const mainJs = join(backendDir, 'dist', 'main.js');
  if (!existsSync(mainJs)) {
    infra.push('backend build did not produce dist/main.js');
    return null;
  }

  const port = await freePort();
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ticket-verifier-')), 'verifier.sqlite');
  console.log(`== start backend on 127.0.0.1:${port} (fresh sqlite db)`);
  const server = spawn(process.execPath, [mainJs], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port), DB_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (d) => process.stderr.write('[backend] ' + d));

  try {
    const healthy = await waitForHealth(`http://127.0.0.1:${port}/api/health`, 60000, () => server.exitCode !== null);
    if (!healthy) {
      infra.push(
        server.exitCode !== null
          ? `backend process exited during start-up (code ${server.exitCode})`
          : 'backend did not become healthy on /api/health within 60s',
      );
      return null;
    }
    console.log('== run API suite (node:test, black-box HTTP)');
    const t = run(process.execPath, ['--test', '--test-reporter=tap', join(here, 'api.test.mjs')], {
      env: { ...process.env, BASE_URL: `http://127.0.0.1:${port}/api` },
      cwd: here,
      shell: false,
    });
    if (server.exitCode !== null) {
      infra.push(`backend process exited during the API suite (code ${server.exitCode})`);
    }
    try {
      const stillUp = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (!stillUp.ok) infra.push(`backend /api/health returned ${stillUp.status} after the API suite`);
    } catch {
      infra.push('backend is not reachable after the API suite');
    }
    const raw = stripAnsi(t.stdout) + '\n' + stripAnsi(t.stderr);
    const parsed = parseTap(raw);
    const runner = { exitCode: t.status, signal: t.signal, error: t.error };
    if (t.error) infra.push(`API suite runner failed to start (${t.error})`);
    if (parsed.results.length === 0) {
      console.error(raw.slice(-3000));
      infra.push(`API suite produced no TAP results (exit code ${t.status})`);
      return null;
    }
    // surface diagnostic lines printed by the tests (e.g. the measured p95 latency)
    const diagnostics = raw
      .split(/\r?\n/)
      .filter((l) => l.includes('[PERF]'))
      .map((l) => l.replace(/^#\s*/, '').trim());
    for (const line of diagnostics) console.log('  ' + line);
    return { results: parsed.results, summary: parsed.summary, plan: parsed.plan, runner, diagnostics };
  } finally {
    server.kill();
  }
}

// ---------------------------------------------------------------- Angular UI suite
function runUiSuite(infra) {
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
    const raw = stripAnsi(r.stdout) + '\n' + stripAnsi(r.stderr);
    const parsed = parseUiOutput(raw);
    const summary = parseVitestSummary(raw);
    const runner = { exitCode: r.status, signal: r.signal, error: r.error };
    if (r.error) infra.push(`UI suite runner failed to start (${r.error})`);
    if (parsed.results.length === 0) {
      console.error(raw.slice(-4000));
      infra.push(`UI suite produced no [VERIFIER] results (exit code ${r.status})`);
      return { results: [], summary, runner };
    }
    return { results: parsed.results, summary, runner };
  } finally {
    rmSync(destDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- main
const skippedParts = [];
if (skipApi) skippedParts.push('api');
if (skipUi) skippedParts.push('ui');

console.log(
  `verifier: mode=${mode} target=${target}${skippedParts.length ? ` (PARTIAL: skip ${skippedParts.join('+')})` : ''}`,
);

if (!existsSync(join(backendDir, 'node_modules'))) {
  console.error(`missing ${join(backendDir, 'node_modules')} — run "npm ci" in ${backendDir} first`);
  process.exit(2);
}
if (!existsSync(join(frontendDir, 'node_modules'))) {
  console.error(`missing ${join(frontendDir, 'node_modules')} — run "npm ci" in ${frontendDir} first`);
  process.exit(2);
}

const infra = [];
const unit = runUnitSuite(infra);
let api = null;
let ui = null;
if (!skipApi) api = await runApiSuite(infra);
if (!skipUi) ui = runUiSuite(infra);

const allResults = [...unit.results, ...(api?.results ?? []), ...(ui?.results ?? [])];

console.log('\n== results');
for (const r of allResults) {
  const group = r.name.startsWith('UNIT-')
    ? 'unit'
    : r.name.startsWith('REG ') || r.name.startsWith('UI-REG')
      ? 'reg'
      : 'new';
  console.log(`  [${r.ok ? 'PASS' : 'FAIL'}] (${group}) ${r.name}${r.failureKind && !r.ok ? `  <${r.failureKind}>` : ''}`);
}

const ev = evaluate({ mode, api, ui, unit, manifest, infra, skippedParts });

console.log(
  `\nREG: ${ev.counts.regPass}/${ev.counts.regTotal} pass | NEW: ${ev.counts.newPass}/${ev.counts.newTotal} pass | ` +
    `UNIT: ${ev.counts.unitPass}/${ev.counts.unitTotal} pass | total ${ev.counts.total + ev.counts.unitTotal}`,
);
console.log(
  `runners: api=${api?.runner ? `${api.runner.exitCode}${api.runner.signal ? '/' + api.runner.signal : ''}` : 'skipped'} ` +
    `ui=${ui?.runner ? `${ui.runner.exitCode}${ui.runner.signal ? '/' + ui.runner.signal : ''}` : 'skipped'}`,
);
if (ev.reasons.length > 0) {
  console.log('\nreasons:');
  for (const reason of ev.reasons) console.log('  - ' + reason);
}

if (ev.partial) {
  console.log(`\nVERDICT: PARTIAL — skipped suite(s) [${skippedParts.join(', ')}]; this is NOT a complete acceptance run.`);
} else if (ev.verdict) {
  console.log(`\nVERDICT: OK — ${mode} expectation met (${ev.counts.total + ev.counts.unitTotal} checks)`);
} else {
  console.log(`\nVERDICT: NOT MET — ${mode} expectation failed`);
}

if (jsonOut) {
  writeFileSync(
    jsonOut,
    JSON.stringify(
      {
        mode,
        target,
        verdict: ev.verdict,
        partial: ev.partial,
        reasons: ev.reasons,
        counts: ev.counts,
        diagnostics: api?.diagnostics ?? [],
        runners: { api: api?.runner ?? null, ui: ui?.runner ?? null },
        tapSummary: api?.summary ?? null,
        uiSummary: ui?.summary ?? null,
        workspaceFrontendTests: unit?.frontendTests ?? null,
        results: allResults,
      },
      null,
      2,
    ),
    'utf8',
  );
}

if (ev.partial) process.exit(3);
process.exit(ev.verdict ? 0 : 1);
