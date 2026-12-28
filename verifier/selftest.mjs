#!/usr/bin/env node
/**
 * Fault-injection self-test for the verifier itself.
 *
 *   node verifier/selftest.mjs                # fast unit checks of the verdict logic (no processes spawned)
 *   node verifier/selftest.mjs --integration  # additionally run real fault injections against the workspace
 *                                             # (build broken / regression broken / solution on unpatched
 *                                             #  workspace) and require the verifier to report NOT MET
 *
 * Exit code 0 = all self-tests passed.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const workspace = resolve(root, 'workspace');
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const integration = process.argv.includes('--integration');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  [OK]   ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`  [FAIL] ${name} -> ${e.message}`);
  }
}

// ---------------------------------------------------------------- unit: verdict logic
function apiSet({ regOk = true, newOk = false, failKind = 'assertion' } = {}) {
  const results = [];
  for (const n of manifest.api.reg) results.push({ name: n, ok: regOk, skipped: false, failureKind: regOk ? null : 'assertion' });
  for (const n of manifest.api.new) results.push({ name: n, ok: newOk, skipped: false, failureKind: newOk ? null : failKind });
  const pass = results.filter((r) => r.ok).length;
  return {
    results,
    summary: { tests: results.length, pass, fail: results.length - pass, cancelled: 0, skipped: 0, todo: 0 },
  };
}
function uiSet({ regOk = true, newOk = false } = {}) {
  const results = [];
  for (const n of manifest.ui.reg) results.push({ name: n, ok: regOk, skipped: false, failureKind: regOk ? null : 'assertion' });
  for (const n of manifest.ui.new) results.push({ name: n, ok: newOk, skipped: false, failureKind: newOk ? null : 'assertion' });
  return { results };
}
const runEval = (over) => evaluate({ api: apiSet(), ui: uiSet(), manifest, ...over });

console.log('== unit: verdict logic (evaluate)');

check('solution: everything passes -> verdict true', () => {
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, true, ev.reasons.join('; '));
  assert.equal(ev.counts.total, manifest.api.reg.length + manifest.api.new.length + manifest.ui.reg.length + manifest.ui.new.length);
});

check('solution: one NEW test fails -> verdict false', () => {
  const ui = uiSet({ newOk: true });
  ui.results[ui.results.length - 1].ok = false;
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui });
  assert.equal(ev.verdict, false);
});

check('solution: one REG test fails -> verdict false', () => {
  const api = apiSet({ newOk: true, regOk: false });
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
});

check('missing test -> verdict false (reports missing name)', () => {
  const api = apiSet({ newOk: true });
  const dropped = api.results.pop().name;
  api.summary.tests -= 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes(dropped) && r.includes('missing')), ev.reasons.join('; '));
});

check('duplicate test -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.results.push({ ...api.results[0] });
  api.summary.tests += 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('duplicate')));
});

check('unexpected extra test -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.results.push({ name: 'NEW some stray test', ok: true, skipped: false, failureKind: null });
  api.summary.tests += 1;
  api.summary.pass += 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('unexpected')));
});

check('infrastructure failure (build/start) -> verdict false even if tests look fine', () => {
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui: uiSet({ newOk: true }), infra: ['backend build failed (exit code 2)'] });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('infra')));
});

check('infrastructure failure -> baseline also false', () => {
  const ev = runEval({ mode: 'baseline', infra: ['backend did not become healthy'] });
  assert.equal(ev.verdict, false);
});

check('TAP cancelled/skipped > 0 -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.summary.cancelled = 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('cancelled')));
});

check('TAP summary count mismatch -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.summary.tests += 3;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
});

check('partial run (--skip-ui) -> verdict false + partial true', () => {
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui: null, skippedParts: ['ui'] });
  assert.equal(ev.verdict, false);
  assert.equal(ev.partial, true);
  assert.ok(ev.reasons.some((r) => r.includes('partial')));
});

check('baseline: REG pass & NEW fail with assertions -> verdict true', () => {
  const ev = runEval({ mode: 'baseline' });
  assert.equal(ev.verdict, true, ev.reasons.join('; '));
});

check('baseline: a NEW test passes -> verdict false', () => {
  const api = apiSet();
  api.results[manifest.api.reg.length].ok = true;
  api.results[manifest.api.reg.length].failureKind = null;
  api.summary.pass += 1;
  api.summary.fail -= 1;
  const ev = runEval({ mode: 'baseline', api });
  assert.equal(ev.verdict, false);
});

check('baseline: NEW fail with an infrastructure-type error -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', api: apiSet({ failKind: 'infra' }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('infrastructure')));
});

check('baseline: a REG test fails -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', api: apiSet({ regOk: false }) });
  assert.equal(ev.verdict, false);
});

// ---------------------------------------------------------------- integration fault injections
function runVerifier(args, timeoutMs = 300000) {
  const out = join(mkdtempSync(join(tmpdir(), 'verifier-selftest-')), 'result.json');
  const res = spawnSync(process.execPath, [join(here, 'run.mjs'), ...args, '--json', out], {
    cwd: root,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  let json = null;
  if (existsSync(out)) {
    try {
      json = JSON.parse(readFileSync(out, 'utf8'));
    } catch {
      json = null;
    }
    rmSync(dirname(out), { recursive: true, force: true });
  }
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '', json };
}

if (integration) {
  console.log('\n== integration: fault injections against workspace');

  check('sanity: baseline (full) passes with exit code 0', () => {
    const r = runVerifier(['--mode', 'baseline', '--target', workspace]);
    assert.equal(r.status, 0, `exit ${r.status}\n${r.stdout.slice(-1500)}`);
    assert.ok(r.json && r.json.verdict === true && r.json.partial === false);
  });

  check('inject: solution mode on the unpatched workspace -> NOT MET (exit 1)', () => {
    const r = runVerifier(['--mode', 'solution', '--target', workspace]);
    assert.equal(r.status, 1, `exit ${r.status}`);
    assert.ok(r.json && r.json.verdict === false);
  });

  check('inject: backend build broken -> NOT MET with an infra reason', () => {
    const broken = join(workspace, 'backend', 'src', '__selftest_broken__.ts');
    writeFileSync(broken, 'export const broken: = ;\n', 'utf8');
    try {
      const r = runVerifier(['--mode', 'baseline', '--skip-ui', '--target', workspace]);
      assert.ok(r.json, 'expected machine-readable result');
      assert.equal(r.json.verdict, false, 'build failure must not be a pass');
      assert.ok(r.json.reasons.some((x) => x.includes('infra') && x.includes('build')), r.json.reasons.join('; '));
      assert.notEqual(r.status, 0);
    } finally {
      rmSync(broken, { force: true });
    }
  });

  check('inject: regression broken (default pageSize 10 -> 20) -> baseline NOT MET', () => {
    const servicePath = join(workspace, 'backend', 'src', 'tickets', 'tickets.service.ts');
    const original = readFileSync(servicePath, 'utf8');
    const needle = "parsePositiveInt(query.pageSize, 10, 'pageSize')";
    assert.ok(original.includes(needle), 'expected the pageSize default in tickets.service.ts');
    writeFileSync(servicePath, original.replace(needle, "parsePositiveInt(query.pageSize, 20, 'pageSize')"), 'utf8');
    try {
      const r = runVerifier(['--mode', 'baseline', '--skip-ui', '--target', workspace]);
      assert.ok(r.json, 'expected machine-readable result');
      assert.equal(r.json.verdict, false, 'a regression must fail the baseline run');
      assert.ok(r.json.reasons.some((x) => x.includes('REG') || x.includes('failed') || x.includes('must pass')), r.json.reasons.join('; '));
      assert.notEqual(r.status, 0);
    } finally {
      writeFileSync(servicePath, original, 'utf8');
    }
  });
}

console.log(`\nselftest: ${failures === 0 ? 'ALL OK' : failures + ' FAILURE(S)'}${integration ? ' (unit + integration)' : ' (unit only)'}`);
process.exit(failures === 0 ? 0 : 1);
