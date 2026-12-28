/**
 * Pure helpers for the verifier: output parsers and the verdict logic.
 * Kept dependency-free so they can be unit-tested by selftest.mjs.
 */

/** Strip ANSI colour codes. */
export function stripAnsi(s) {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/\u001b\[[0-9;]*m/g, '');
}

/**
 * Parse `node --test --test-reporter=tap` output (top-level tests).
 * Returns {
 *   results: [{ name, ok, skipped, failureKind }],
 *   summary: { tests, pass, fail, cancelled, skipped, todo },
 *   plan: number|null   // from the TAP plan line "1..N"
 * }
 * failureKind is null for passing tests, otherwise 'assertion' | 'infra' | 'other'.
 */
export function parseTap(text) {
  const lines = stripAnsi(text).split(/\r?\n/);
  const results = [];
  const summary = {};
  let plan = null;
  let cur = null;

  const flush = () => {
    if (!cur) return;
    const blockText = cur.block.join('\n');
    let failureKind = null;
    if (!cur.ok) {
      if (/code:\s*'ERR_ASSERTION'/.test(blockText) || /name:\s*'AssertionError'/.test(blockText)) {
        failureKind = 'assertion';
      } else if (
        /ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|fetch failed|socket hang up|UND_ERR|Timeout/i.test(blockText)
      ) {
        failureKind = 'infra';
      } else {
        failureKind = 'other';
      }
    }
    results.push({ name: cur.name, ok: cur.ok, skipped: cur.skipped, failureKind });
    cur = null;
  };

  for (const line of lines) {
    const pm = /^1\.\.(\d+)\s*$/.exec(line);
    if (pm) {
      plan = Number(pm[1]);
      continue;
    }
    const m = /^(ok|not ok) (\d+) - (.+)$/.exec(line);
    if (m) {
      flush();
      let name = m[3].trim();
      let skipped = false;
      const skipMatch = /\s+#\s*SKIP\b.*$/i.exec(name);
      if (skipMatch) {
        skipped = true;
        name = name.slice(0, skipMatch.index).trim();
      }
      cur = { name, ok: m[1] === 'ok', skipped, block: [] };
      continue;
    }
    const sm = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)/.exec(line);
    if (sm) {
      summary[sm[1]] = Number(sm[2]);
      continue;
    }
    if (cur && line.startsWith('  ')) {
      cur.block.push(line);
    }
  }
  flush();
  return { results, summary, plan };
}

/**
 * Classify the failure message printed by verifier/ui/verifier.spec.ts (`[VERIFIER] FAIL <name> :: <detail>`).
 *   'assertion' - a real expect() failure (AssertionError / "expected ... to ...");
 *   'infra'     - connection-style error (backend unreachable, timeout ...);
 *   'other'     - anything else: unexpected TypeError / ReferenceError / runner errors ...
 */
export function classifyUiFailure(message) {
  const msg = String(message ?? '');
  if (!msg.trim()) return 'other';
  if (/ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|fetch failed|socket hang up/i.test(msg)) return 'infra';
  if (/AssertionError/.test(msg)) return 'assertion';
  if (/\bexpected\b[\s\S]*\bto\b/i.test(msg)) return 'assertion';
  if (/\btoBe[A-Z]\w*\b|\btoEqual\b|\btoContain\b|\btoMatch\b/.test(msg)) return 'assertion';
  return 'other';
}

/**
 * Parse the `[VERIFIER] PASS|FAIL <name> :: <detail>` lines printed by verifier/ui/verifier.spec.ts.
 * Returns { results: [{ name, ok, skipped: false, failureKind, detail }] }.
 * `failureKind` is classified from the printed error detail, so an unexpected TypeError / runtime
 * error is NOT reported as an assertion failure.
 */
export function parseUiOutput(text) {
  const results = [];
  for (const raw of stripAnsi(text).split(/\r?\n/)) {
    const m = /^\[VERIFIER\] (PASS|FAIL) (.+?)(?: :: (.*))?$/.exec(raw.trim());
    if (m) {
      const ok = m[1] === 'PASS';
      const detail = m[3] ?? '';
      results.push({ name: m[2].trim(), ok, skipped: false, failureKind: ok ? null : classifyUiFailure(detail), detail });
    }
  }
  return { results };
}

/**
 * Parse per-file result lines of a vitest run (`ng test --watch=false`):
 *   ✓  frontend  src/app/app.spec.ts (2 tests) 32ms
 * Returns a map: { "src/app/app.spec.ts": 2, ... }.
 */
export function parseVitestFileTests(text) {
  const out = {};
  for (const raw of stripAnsi(text).split(/\r?\n/)) {
    const m = /([A-Za-z0-9_\-./\\]+\.spec\.ts)\s+\((\d+)\s+tests?\)/.exec(raw);
    if (m) {
      const file = m[1].replace(/\\/g, '/');
      out[file] = (out[file] ?? 0) + Number(m[2]);
    }
  }
  return out;
}

/** Parse the vitest summary block printed by `ng test --watch=false`. */
export function parseVitestSummary(text) {
  const lines = stripAnsi(text).split(/\r?\n/);
  const out = { tests: null, files: null };

  const parseLine = (line) => {
    const m = /^(Tests|Test Files)\s+(.+?)\s*\((\d+)\)\s*$/.exec(line.trim());
    if (!m) return null;
    const total = Number(m[3]);
    const parts = {};
    for (const seg of m[2].split('|')) {
      const mm = /^\s*(\d+)\s+(failed|passed|skipped|todo|pending)\s*$/.exec(seg.trim());
      if (mm) parts[mm[2]] = Number(mm[1]);
    }
    return { total, ...parts };
  };

  for (const line of lines) {
    const t = parseLine(line);
    if (!t) continue;
    if (line.trim().startsWith('Tests')) out.tests = t;
    else out.files = t;
  }
  return out;
}

/**
 * Decide whether a verifier run is acceptable.
 *
 * @param {object} input
 * @param {'baseline'|'solution'|'submission'} input.mode
 * @param {object|null} input.api     { results, summary, plan, runner: { exitCode, signal, error } } or null when skipped
 * @param {object|null} input.ui      { results, summary, runner: { exitCode, signal, error } } or null when skipped
 * @param {object|null} input.unit    { results, frontendTests } — the workspace's own unit tests
 *                                    (the shipped ones must exist and pass; solver-added ones may exist but must pass)
 * @param {object} input.manifest     parsed manifest.json
 * @param {string[]} [input.infra]    infrastructure problems (build/start/parse failures)
 * @param {string[]} [input.skippedParts] e.g. ['ui'] when --skip-ui was used
 * @returns {{ verdict: boolean, partial: boolean, reasons: string[], counts: object }}
 */
export function evaluate({ mode, api, ui, unit, manifest, infra = [], skippedParts = [] }) {
  const reasons = [];
  const partial = skippedParts.length > 0;

  for (const msg of infra) reasons.push('infra: ' + msg);

  const checkSuite = (group, results, expectedNames) => {
    const counts = new Map();
    for (const r of results) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
    for (const name of expectedNames) {
      const c = counts.get(name) ?? 0;
      if (c === 0) reasons.push(`${group}: missing test "${name}"`);
      if (c > 1) reasons.push(`${group}: duplicate test "${name}" (x${c})`);
    }
    for (const name of counts.keys()) {
      if (!expectedNames.includes(name)) reasons.push(`${group}: unexpected test "${name}"`);
    }
    if (results.length !== expectedNames.length) {
      reasons.push(`${group}: expected ${expectedNames.length} tests, got ${results.length}`);
    }
    for (const r of results) {
      if (r.skipped) reasons.push(`${group}: test was skipped "${r.name}"`);
    }
  };

  /** A child process that crashed, was killed, or exited with an unexpected code is a failure. */
  const checkRunner = (group, suite) => {
    const r = suite?.runner;
    if (!r) {
      reasons.push(`${group}: runner result missing`);
      return;
    }
    if (r.error) reasons.push(`${group}: runner failed to start (${r.error})`);
    if (r.signal) reasons.push(`${group}: runner terminated by signal ${r.signal}`);
    const expected = mode === 'baseline' ? 1 : 0;
    if (r.exitCode !== expected) {
      reasons.push(`${group}: runner exit code ${r.exitCode} (expected ${expected} in ${mode} mode)`);
    }
  };

  // ------------------------------------------------------------ API suite (TAP)
  if (api) {
    checkSuite('api', api.results, [...manifest.api.reg, ...manifest.api.new]);
    checkRunner('api', api);

    const s = api.summary;
    if (!s || s.tests === undefined) {
      reasons.push('api: TAP summary (# tests / # pass / # fail) missing');
    } else {
      const okCount = api.results.filter((r) => r.ok).length;
      const badCount = api.results.length - okCount;
      if (api.plan === null || api.plan === undefined) reasons.push('api: TAP plan line (1..N) missing');
      else if (api.plan !== api.results.length) {
        reasons.push(`api: TAP plan 1..${api.plan} does not match the ${api.results.length} parsed test results`);
      }
      if (s.tests !== api.results.length) reasons.push(`api: TAP summary tests=${s.tests} does not match ${api.results.length} parsed results`);
      if (s.pass !== okCount) reasons.push(`api: TAP summary pass=${s.pass} does not match ${okCount} ok results`);
      if (s.fail !== badCount) reasons.push(`api: TAP summary fail=${s.fail} does not match ${badCount} failed results`);
      if ((s.cancelled ?? 0) !== 0) reasons.push(`api: ${s.cancelled} cancelled test(s)`);
      if ((s.skipped ?? 0) !== 0) reasons.push(`api: ${s.skipped} skipped test(s)`);
      if ((s.todo ?? 0) !== 0) reasons.push(`api: ${s.todo} todo test(s)`);
      if (s.tests !== manifest.api.reg.length + manifest.api.new.length) {
        reasons.push(`api: TAP summary reports ${s.tests} tests, expected ${manifest.api.reg.length + manifest.api.new.length}`);
      }
    }
  }

  // ------------------------------------------------------------ UI suite (vitest)
  if (ui) {
    checkSuite('ui', ui.results, [...manifest.ui.reg, ...manifest.ui.new]);
    checkRunner('ui', ui);

    const vs = ui.summary;
    // The workspace may legitimately contain extra solver-written unit tests: the UI run's vitest
    // summary is checked against the number of workspace frontend tests that actually passed in
    // the dedicated unit run (unit.frontendTests), falling back to the shipped count.
    const workspaceFe =
      unit && typeof unit.frontendTests === 'number' ? unit.frontendTests : (manifest.unit?.frontendCount ?? 0);
    if (!vs || !vs.tests) {
      reasons.push('ui: vitest summary ("Tests  N passed (N)") missing');
    } else {
      const uiPass = ui.results.filter((r) => r.ok).length;
      const uiFail = ui.results.length - uiPass;
      const expectedTotal = manifest.ui.reg.length + manifest.ui.new.length + workspaceFe;
      if (vs.tests.total !== expectedTotal) {
        reasons.push(`ui: vitest summary total=${vs.tests.total}, expected ${expectedTotal} (${manifest.ui.reg.length + manifest.ui.new.length} verifier UI + ${workspaceFe} workspace frontend unit tests)`);
      }
      if ((vs.tests.passed ?? 0) !== uiPass + workspaceFe) {
        reasons.push(`ui: vitest summary passed=${vs.tests.passed}, expected ${uiPass + workspaceFe} (verifier UI passes + ${workspaceFe} workspace frontend unit tests)`);
      }
      if ((vs.tests.failed ?? 0) !== uiFail) {
        reasons.push(`ui: vitest summary failed=${vs.tests.failed}, expected ${uiFail}`);
      }
      if ((vs.tests.skipped ?? 0) !== 0) reasons.push(`ui: vitest summary skipped=${vs.tests.skipped}`);
      if ((vs.tests.todo ?? 0) !== 0) reasons.push(`ui: vitest summary todo=${vs.tests.todo}`);
    }
  }

  // ------------------------------------------------------------ workspace unit tests
  // The shipped unit tests in manifest.unit.tests must exist (exactly once) and pass.
  // A solver may add own unit tests: they are allowed, but they must pass as well.
  if (unit) {
    const required = manifest.unit?.tests ?? [];
    for (const name of required) {
      const c = unit.results.filter((r) => r.name === name).length;
      if (c === 0) reasons.push(`unit: missing required test "${name}"`);
      if (c > 1) reasons.push(`unit: duplicate required test "${name}" (x${c})`);
    }
    for (const r of unit.results) {
      if (r.skipped) reasons.push(`unit: test was skipped "${r.name}"`);
      else if (!r.ok) {
        const kind = required.includes(r.name) ? 'existing unit test failed' : 'added unit test failed';
        reasons.push(`${mode}: ${kind}: "${r.name}"`);
      }
    }
  } else {
    reasons.push('unit: existing unit test results missing');
  }

  // ------------------------------------------------------------ mode expectation
  const all = [...(api?.results ?? []), ...(ui?.results ?? [])];
  const isReg = (n) => n.startsWith('REG ') || n.startsWith('UI-REG');
  const reg = all.filter((r) => isReg(r.name));
  const nw = all.filter((r) => !isReg(r.name));

  if (reasons.length === 0) {
    if (mode === 'baseline') {
      for (const r of reg) {
        if (!r.ok) reasons.push(`baseline: REG test must pass but failed: "${r.name}"`);
      }
      for (const r of nw) {
        if (r.ok) reasons.push(`baseline: NEW test must fail on the initial workspace but passed: "${r.name}"`);
        else if (r.failureKind === 'infra') {
          reasons.push(`baseline: NEW test "${r.name}" failed with an infrastructure error, not an assertion`);
        } else if (r.failureKind !== 'assertion') {
          reasons.push(
            `baseline: NEW test "${r.name}" failed with a non-assertion error (kind: ${r.failureKind ?? 'unknown'}), not an assertion`,
          );
        }
      }
      if (reg.length === 0) reasons.push('baseline: no REG results');
      if (nw.length === 0) reasons.push('baseline: no NEW results');
    } else {
      for (const r of all) {
        if (!r.ok) reasons.push(`${mode}: test failed: "${r.name}"`);
      }
    }
  }

  if (partial) {
    reasons.push(`partial run: skipped suite(s) [${skippedParts.join(', ')}] — this is NOT a complete acceptance run`);
  }

  return {
    verdict: reasons.length === 0,
    partial,
    reasons,
    counts: {
      total: all.length,
      regPass: reg.filter((r) => r.ok).length,
      regTotal: reg.length,
      newPass: nw.filter((r) => r.ok).length,
      newTotal: nw.length,
      unitPass: (unit?.results ?? []).filter((r) => r.ok).length,
      unitTotal: (unit?.results ?? []).length,
    },
  };
}
