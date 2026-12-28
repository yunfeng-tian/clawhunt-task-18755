#!/usr/bin/env node
/**
 * Fault-injection self-test for the verifier itself.
 *
 *   node verifier/selftest.mjs                # fast unit checks of the verdict logic (no processes spawned)
 *   node verifier/selftest.mjs --integration  # additionally run real fault injections against the workspace
 *
 * Integration injections (with --integration):
 *   1. sanity: baseline (full) passes with exit code 0
 *   2. solution mode on the unpatched workspace -> NOT MET (exit 1)
 *   3. backend build broken -> NOT MET with an infra reason
 *   4. backend fails to start (crash in main.ts) -> baseline NOT MET (infra anomaly)
 *   5. regression broken (default pageSize 10 -> 20) -> baseline NOT MET
 *   6. a UI-NEW test dies with an unexpected TypeError instead of an assertion failure ->
 *      baseline NOT MET (VERIFIER_SELFTEST_UI_TYPEERROR=1)
 *   7. reference solution applied: solution (full) passes with exit code 0
 *   8. a solver adds legal extra unit tests (backend + frontend) -> solution STILL passes (exit 0)
 *   9. all results print PASS but the UI test runner exits non-zero -> NOT MET
 *      (VERIFIER_SELFTEST_UI_EXIT_NONZERO=1 makes the UI spec fail in afterAll)
 *  10. the test program prints every PASS mark and then dies -> NOT MET
 *      (VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS=1 makes api.test.mjs exit(3) in its after() hook)
 *   then the workspace is restored (`git checkout -- workspace && git clean -fd workspace`).
 *
 * NOTE: --integration modifies and restores `workspace/`, so run it in a disposable clean clone.
 *
 * Exit code 0 = all self-tests passed.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate, parseUiOutput } from './lib.mjs';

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

// ---------------------------------------------------------------- synthetic suites
function apiSet({ regOk = true, newOk = false, failKind = 'assertion', runner = {} } = {}) {
  const results = [];
  for (const n of manifest.api.reg) results.push({ name: n, ok: regOk, skipped: false, failureKind: regOk ? null : 'assertion' });
  for (const n of manifest.api.new) results.push({ name: n, ok: newOk, skipped: false, failureKind: newOk ? null : failKind });
  const pass = results.filter((r) => r.ok).length;
  const expectedExit = newOk && regOk ? 0 : 1; // node:test exits 1 when any test fails
  return {
    results,
    summary: { tests: results.length, pass, fail: results.length - pass, cancelled: 0, skipped: 0, todo: 0 },
    plan: results.length,
    runner: { exitCode: expectedExit, signal: null, error: null, ...runner },
  };
}

function uiSet({ regOk = true, newOk = false, failKind = 'assertion', runner = {}, extraFrontend = 0 } = {}) {
  const results = [];
  for (const n of manifest.ui.reg) results.push({ name: n, ok: regOk, skipped: false, failureKind: regOk ? null : 'assertion' });
  for (const n of manifest.ui.new) results.push({ name: n, ok: newOk, skipped: false, failureKind: newOk ? null : failKind });
  const pass = results.filter((r) => r.ok).length;
  const workspaceFe = manifest.unit.frontendCount + extraFrontend;
  const expectedExit = regOk && newOk ? 0 : 1;
  return {
    results,
    summary: {
      tests: {
        total: results.length + workspaceFe,
        passed: pass + workspaceFe,
        failed: results.length - pass,
      },
      files: { total: 2 + (extraFrontend > 0 ? 1 : 0), passed: 2 + (extraFrontend > 0 ? 1 : 0), failed: 0 },
    },
    runner: { exitCode: expectedExit, signal: null, error: null, ...runner },
  };
}

function unitSet({ ok = true, extra = 0, frontendExtra = 0 } = {}) {
  const results = manifest.unit.tests.map((n) => ({ name: n, ok, skipped: false, failureKind: ok ? null : 'assertion' }));
  for (let i = 0; i < extra; i++) {
    results.push({ name: `UNIT-BACKEND solver added unit test ${i + 1}`, ok: true, skipped: false, failureKind: null });
  }
  return { results, frontendTests: manifest.unit.frontendCount + frontendExtra };
}

const runEval = (over) => evaluate({ api: apiSet(), ui: uiSet(), unit: unitSet(), manifest, ...over });
const solutionAll = () => ({ mode: 'solution', api: apiSet({ newOk: true }), ui: uiSet({ newOk: true }) });

console.log('== unit: verdict logic (evaluate)');

check('solution: everything passes -> verdict true', () => {
  const ev = runEval(solutionAll());
  assert.equal(ev.verdict, true, ev.reasons.join('; '));
  assert.equal(ev.counts.regTotal, manifest.api.reg.length + manifest.ui.reg.length);
  assert.equal(ev.counts.newTotal, manifest.api.new.length + manifest.ui.new.length);
  assert.equal(ev.counts.unitPass, manifest.unit.tests.length);
});

check('solution: one NEW test fails -> verdict false', () => {
  const ui = uiSet({ newOk: true });
  const last = ui.results.length - 1;
  ui.results[last].ok = false;
  ui.results[last].failureKind = 'assertion';
  ui.summary.tests.passed -= 1;
  ui.summary.tests.failed = 1;
  ui.runner.exitCode = 1;
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui });
  assert.equal(ev.verdict, false);
});

check('solution: one REG test fails -> verdict false', () => {
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true, regOk: false }), ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
});

check('missing test -> verdict false (reports missing name)', () => {
  const api = apiSet({ newOk: true });
  const dropped = api.results.pop().name;
  api.summary.tests -= 1;
  api.summary.pass -= 1;
  api.plan -= 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes(dropped) && r.includes('missing')), ev.reasons.join('; '));
});

check('duplicate test -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.results.push({ ...api.results[0] });
  api.summary.tests += 1;
  api.summary.pass += 1;
  api.plan += 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('duplicate')));
});

check('unexpected extra test -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.results.push({ name: 'NEW some stray test', ok: true, skipped: false, failureKind: null });
  api.summary.tests += 1;
  api.summary.pass += 1;
  api.plan += 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('unexpected')));
});

check('infrastructure failure (build/start) -> verdict false even if tests look fine', () => {
  const ev = runEval({ ...solutionAll(), infra: ['backend build failed (exit code 2)'] });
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

check('TAP summary pass/fail inconsistency -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.summary.pass -= 1;
  api.summary.fail = 1;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('pass=') || r.includes('fail=')), ev.reasons.join('; '));
});

check('TAP plan line missing -> verdict false', () => {
  const api = apiSet({ newOk: true });
  api.plan = null;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('plan')));
});

check('solution: all tests PASS but UI runner exit code 7 -> verdict false', () => {
  const ev = runEval({ ...solutionAll(), ui: uiSet({ newOk: true, runner: { exitCode: 7 } }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('ui: runner exit code 7')), ev.reasons.join('; '));
});

check('solution: all tests PASS but API runner exit code 1 -> verdict false', () => {
  const ev = runEval({ ...solutionAll(), api: apiSet({ newOk: true, runner: { exitCode: 1 } }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('api: runner exit code 1')), ev.reasons.join('; '));
});

check('solution: all tests PASS but runner was killed by a signal -> verdict false', () => {
  const ev = runEval({ ...solutionAll(), api: apiSet({ newOk: true, runner: { signal: 'SIGKILL' } }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('signal')), ev.reasons.join('; '));
});

check('solution: runner result missing -> verdict false', () => {
  const api = apiSet({ newOk: true });
  delete api.runner;
  const ev = runEval({ mode: 'solution', api, ui: uiSet({ newOk: true }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('runner result missing')));
});

check('solution: UI vitest summary total mismatch (existing frontend tests missing) -> verdict false', () => {
  const ui = uiSet({ newOk: true });
  ui.summary.tests.total -= manifest.unit.frontendCount;
  ui.summary.tests.passed -= manifest.unit.frontendCount;
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('vitest summary total')), ev.reasons.join('; '));
});

check('solution: UI vitest summary shows skipped tests -> verdict false', () => {
  const ui = uiSet({ newOk: true });
  ui.summary.tests.skipped = 1;
  const ev = runEval({ mode: 'solution', api: apiSet({ newOk: true }), ui });
  assert.equal(ev.verdict, false);
});

check('solution: workspace unit test failed -> verdict false', () => {
  const ev = runEval({ ...solutionAll(), unit: unitSet({ ok: false }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('existing unit test failed')));
});

check('solution: workspace unit test missing -> verdict false', () => {
  const unit = unitSet();
  unit.results.pop();
  const ev = runEval({ ...solutionAll(), unit });
  assert.equal(ev.verdict, false);
  assert.ok(
    ev.reasons.some((r) => r.includes('unit: missing required test') || r.includes('unit: expected')),
    ev.reasons.join('; '),
  );
});

check('solution: unit results missing -> verdict false', () => {
  const ev = runEval({ ...solutionAll(), unit: null });
  assert.equal(ev.verdict, false);
});

// ---- solver-added unit tests are legal: they must pass, but must never cause a rejection by existing
check('solution: solver adds extra passing unit tests (backend + frontend) -> verdict true', () => {
  const ev = runEval({
    ...solutionAll(),
    unit: unitSet({ extra: 2, frontendExtra: 1 }),
    ui: uiSet({ newOk: true, extraFrontend: 1 }),
  });
  assert.equal(ev.verdict, true, ev.reasons.join('; '));
});

check('solution: identical extra unit tests but the UI summary still uses the old count -> verdict false', () => {
  const ev = runEval({
    ...solutionAll(),
    unit: unitSet({ extra: 2, frontendExtra: 1 }),
    ui: uiSet({ newOk: true, extraFrontend: 0 }),
  });
  assert.equal(ev.verdict, false, 'the UI vitest summary must match the workspace tests that actually passed');
  assert.ok(ev.reasons.some((r) => r.includes('vitest summary total')), ev.reasons.join('; '));
});

check('solution: a solver-added unit test fails -> verdict false', () => {
  const unit = unitSet({ extra: 1 });
  const last = unit.results[unit.results.length - 1];
  last.ok = false;
  last.failureKind = 'assertion';
  const ev = runEval({ ...solutionAll(), unit });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('added unit test failed')), ev.reasons.join('; '));
});

check('solution: a solver-added unit test is skipped -> verdict false', () => {
  const unit = unitSet({ extra: 1 });
  const last = unit.results[unit.results.length - 1];
  last.ok = false;
  last.skipped = true;
  const ev = runEval({ ...solutionAll(), unit });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('skipped')), ev.reasons.join('; '));
});

check('baseline: UI-NEW failure with a non-assertion error (TypeError) -> verdict false', () => {
  const ui = uiSet({ failKind: 'other' });
  const ev = runEval({ mode: 'baseline', ui });
  assert.equal(ev.verdict, false, 'a TypeError is not an expected baseline failure');
  assert.ok(ev.reasons.some((r) => r.includes('non-assertion')), ev.reasons.join('; '));
});

check('baseline: UI-NEW failure with an infrastructure error -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', ui: uiSet({ failKind: 'infra' }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('infrastructure error')), ev.reasons.join('; '));
});

check('parseUiOutput: classifies assertion / TypeError / infrastructure failures separately', () => {
  const text = [
    '[VERIFIER] PASS UI-REG ok',
    '[VERIFIER] FAIL UI-NEW a :: AssertionError: expected null to be truthy',
    '[VERIFIER] FAIL UI-NEW b :: TypeError: selftest: unexpected runtime TypeError in a new-feature UI test',
    '[VERIFIER] FAIL UI-NEW c :: Error: ECONNREFUSED 127.0.0.1:1',
  ].join('\n');
  const { results } = parseUiOutput(text);
  assert.equal(results.length, 4);
  assert.equal(results[0].ok, true);
  assert.equal(results[1].failureKind, 'assertion', JSON.stringify(results[1]));
  assert.equal(results[2].failureKind, 'other', JSON.stringify(results[2]));
  assert.equal(results[3].failureKind, 'infra', JSON.stringify(results[3]));
});

check('partial run (--skip-ui) -> verdict false + partial true', () => {
  const ev = runEval({ ...solutionAll(), ui: null, api: apiSet({ newOk: true }), skippedParts: ['ui'] });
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
  const idx = manifest.api.reg.length;
  api.results[idx].ok = true;
  api.results[idx].failureKind = null;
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

check('baseline: NEW fail with a non-assertion (runner/other) error -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', api: apiSet({ failKind: 'other' }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('non-assertion')), ev.reasons.join('; '));
});

check('baseline: a REG test fails -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', api: apiSet({ regOk: false }) });
  assert.equal(ev.verdict, false);
});

check('baseline: runner exit code 0 (tests reported failures but process exited 0) -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', api: apiSet({ runner: { exitCode: 0 } }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('api: runner exit code 0')), ev.reasons.join('; '));
});

check('baseline: UI runner crashed (exit code 7) -> verdict false', () => {
  const ev = runEval({ mode: 'baseline', ui: uiSet({ runner: { exitCode: 7 } }) });
  assert.equal(ev.verdict, false);
  assert.ok(ev.reasons.some((r) => r.includes('ui: runner exit code 7')));
});

// ---------------------------------------------------------------- integration fault injections
function runVerifier(args, extraEnv = {}, timeoutMs = 300000) {
  const out = join(mkdtempSync(join(tmpdir(), 'verifier-selftest-')), 'result.json');
  const res = spawnSync(process.execPath, [join(here, 'run.mjs'), ...args, '--json', out], {
    cwd: root,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ...extraEnv },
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

function gitWorkspaceRestore() {
  const r = spawnSync('git', ['checkout', '--', 'workspace'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git checkout failed: ' + r.stderr);
  const c = spawnSync('git', ['clean', '-fd', 'workspace'], { cwd: root, encoding: 'utf8' });
  if (c.status !== 0) throw new Error('git clean failed: ' + c.stderr);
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

  check('inject: backend crashes on start -> baseline NOT MET (infra anomaly)', () => {
    const mainPath = join(workspace, 'backend', 'src', 'main.ts');
    const original = readFileSync(mainPath, 'utf8');
    writeFileSync(mainPath, original.replace('async function bootstrap()', "throw new Error('selftest: crash on start');\nasync function bootstrap()"), 'utf8');
    try {
      const r = runVerifier(['--mode', 'baseline', '--skip-ui', '--target', workspace]);
      assert.ok(r.json, 'expected machine-readable result');
      assert.equal(r.json.verdict, false, 'a crash on start must fail the baseline run');
      assert.ok(r.json.reasons.some((x) => x.includes('infra')), r.json.reasons.join('; '));
      assert.notEqual(r.status, 0);
    } finally {
      writeFileSync(mainPath, original, 'utf8');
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

  check('inject: a UI-NEW test fails with an unexpected TypeError (not an assertion) -> baseline NOT MET', () => {
    const r = runVerifier(['--mode', 'baseline', '--target', workspace], { VERIFIER_SELFTEST_UI_TYPEERROR: '1' });
    assert.ok(r.json, 'expected machine-readable result');
    assert.equal(r.json.verdict, false, 'a non-assertion UI failure must not count as an expected baseline failure');
    assert.ok(
      r.json.reasons.some((x) => x.includes('non-assertion') && x.includes('UI-NEW')),
      r.json.reasons.join('; '),
    );
    assert.notEqual(r.status, 0);
  });

  // ---- solution-specific injections: apply the reference solution first, always restore afterwards
  const applied = spawnSync(process.execPath, [join(root, 'reference-solution', 'apply.mjs'), '--target', workspace], {
    cwd: root,
    encoding: 'utf8',
  });
  if (applied.status !== 0) {
    console.log('  [FAIL] could not apply reference solution: ' + applied.stderr);
    failures += 1;
  } else {
    try {
      check('sanity: reference solution (full) passes with exit code 0', () => {
        const r = runVerifier(['--mode', 'solution', '--target', workspace]);
        assert.equal(r.status, 0, `exit ${r.status}\n${r.stdout.slice(-1500)}`);
        assert.ok(r.json && r.json.verdict === true);
      });

      check('accept: a solver adds legal extra unit tests (backend + frontend) -> solution still passes (exit 0)', () => {
        const beSpec = join(workspace, 'backend', 'src', 'tickets', 'solver_extra.spec.ts');
        const feSpec = join(workspace, 'frontend', 'src', 'app', 'solver-extra.spec.ts');
        writeFileSync(
          beSpec,
          [
            "import { describe, expect, it } from 'vitest';",
            '',
            "describe('solver added unit tests', () => {",
            "  it('adds a passing backend unit test', () => {",
            '    expect(1 + 1).toBe(2);',
            '  });',
            '});',
            '',
          ].join('\n'),
          'utf8',
        );
        writeFileSync(
          feSpec,
          [
            "describe('solver added frontend specs', () => {",
            "  it('adds a passing frontend spec', () => {",
            '    expect(true).toBe(true);',
            '  });',
            '});',
            '',
          ].join('\n'),
          'utf8',
        );
        try {
          const r = runVerifier(['--mode', 'solution', '--target', workspace]);
          assert.equal(r.status, 0, `extra passing unit tests must not be rejected\n${r.stdout.slice(-1500)}`);
          assert.ok(r.json && r.json.verdict === true);
          assert.ok(
            r.json.results.some((x) => x.name.includes('adds a passing backend unit test')),
            'the added backend unit test should be reported as a result',
          );
          assert.equal(r.json.workspaceFrontendTests, manifest.unit.frontendCount + 1);
        } finally {
          rmSync(beSpec, { force: true });
          rmSync(feSpec, { force: true });
        }
      });

      check('inject: all 33 results PASS but UI runner exits non-zero -> NOT MET', () => {
        const r = runVerifier(['--mode', 'solution', '--target', workspace], { VERIFIER_SELFTEST_UI_EXIT_NONZERO: '1' });
        assert.ok(r.json, 'expected machine-readable result');
        assert.equal(r.json.verdict, false, 'non-zero UI runner exit code must not pass');
        assert.ok(r.json.reasons.some((x) => x.includes('ui: runner exit code')), r.json.reasons.join('; '));
        assert.notEqual(r.status, 0);
      });

      check('inject: test program prints every PASS mark then exits abnormally -> NOT MET', () => {
        const r = runVerifier(['--mode', 'solution', '--target', workspace], { VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS: '1' });
        assert.ok(r.json, 'expected machine-readable result');
        assert.equal(r.json.verdict, false, 'a crashed test process must not pass');
        assert.ok(
          r.json.reasons.some((x) => x.includes('api: runner exit code') || x.includes('summary') || x.includes('plan')),
          r.json.reasons.join('; '),
        );
        assert.notEqual(r.status, 0);
      });
    } finally {
      gitWorkspaceRestore();
    }
  }
}

console.log(`\nselftest: ${failures === 0 ? 'ALL OK' : failures + ' FAILURE(S)'}${integration ? ' (unit + integration)' : ' (unit only)'}`);
process.exit(failures === 0 ? 0 : 1);
