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
 * Returns { results: [{ name, ok, skipped, failureKind }], summary: { tests, pass, fail, cancelled, skipped, todo } }.
 * failureKind is null for passing tests, otherwise 'assertion' | 'infra' | 'other'.
 */
export function parseTap(text) {
  const lines = stripAnsi(text).split(/\r?\n/);
  const results = [];
  const summary = {};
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
  return { results, summary };
}

/**
 * Parse the `[VERIFIER] PASS|FAIL <name>` lines printed by verifier/ui/verifier.spec.ts.
 * Returns { results: [{ name, ok, skipped: false, failureKind }] }.
 */
export function parseUiOutput(text) {
  const results = [];
  for (const raw of stripAnsi(text).split(/\r?\n/)) {
    const m = /^\[VERIFIER\] (PASS|FAIL) (.+?)(?: :: .*)?$/.exec(raw.trim());
    if (m) {
      const ok = m[1] === 'PASS';
      results.push({ name: m[2].trim(), ok, skipped: false, failureKind: ok ? null : 'assertion' });
    }
  }
  return { results };
}

/**
 * Decide whether a verifier run is acceptable.
 *
 * @param {object} input
 * @param {'baseline'|'solution'|'submission'} input.mode
 * @param {{results: Array, summary?: object}|null} input.api   null when the API suite was skipped
 * @param {{results: Array}|null} input.ui                      null when the UI suite was skipped
 * @param {object} input.manifest                               parsed manifest.json
 * @param {string[]} [input.infra]                              infrastructure problems (build/start/parse failures)
 * @param {string[]} [input.skippedParts]                       e.g. ['ui'] when --skip-ui was used
 * @returns {{ verdict: boolean, partial: boolean, reasons: string[], counts: object }}
 */
export function evaluate({ mode, api, ui, manifest, infra = [], skippedParts = [] }) {
  const reasons = [];
  const partial = skippedParts.length > 0;

  for (const msg of infra) reasons.push('infra: ' + msg);

  const checkSuite = (group, results, expectedReg, expectedNew) => {
    const expected = [...expectedReg, ...expectedNew];
    const counts = new Map();
    for (const r of results) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
    for (const name of expected) {
      const c = counts.get(name) ?? 0;
      if (c === 0) reasons.push(`${group}: missing test "${name}"`);
      if (c > 1) reasons.push(`${group}: duplicate test "${name}" (x${c})`);
    }
    for (const name of counts.keys()) {
      if (!expected.includes(name)) reasons.push(`${group}: unexpected test "${name}"`);
    }
    if (results.length !== expected.length) {
      reasons.push(`${group}: expected ${expected.length} tests, got ${results.length}`);
    }
    for (const r of results) {
      if (r.skipped) reasons.push(`${group}: test was skipped "${r.name}"`);
    }
  };

  if (api) {
    checkSuite('api', api.results, manifest.api.reg, manifest.api.new);
    const expectedTotal = manifest.api.reg.length + manifest.api.new.length;
    const s = api.summary ?? {};
    if (api.summary === undefined) {
      reasons.push('api: TAP summary missing');
    } else {
      if (s.cancelled) reasons.push(`api: ${s.cancelled} cancelled test(s)`);
      if (s.skipped) reasons.push(`api: ${s.skipped} skipped test(s)`);
      if (s.todo) reasons.push(`api: ${s.todo} todo test(s)`);
      if (s.tests !== expectedTotal) {
        reasons.push(`api: TAP summary reports ${s.tests} tests, expected ${expectedTotal}`);
      }
    }
  }
  if (ui) {
    checkSuite('ui', ui.results, manifest.ui.reg, manifest.ui.new);
  }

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
    },
  };
}
