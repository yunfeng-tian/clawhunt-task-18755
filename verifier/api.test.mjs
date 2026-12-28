/**
 * Black-box API verifier for the task "工单管理系统：标签体系 + 组合筛选 + 批量改状态与操作历史".
 *
 * It only talks HTTP to a running backend (BASE_URL, e.g. http://127.0.0.1:3400/api).
 * It never imports workspace code and never inspects the database, so any correct
 * implementation that keeps the HTTP contract passes.
 *
 * Test names are prefixed:
 *   "REG " – behaviour that exists in the initial workspace and must keep working;
 *   "NEW " – behaviour required by the task (missing on the initial workspace).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL;
if (!BASE) {
  throw new Error('BASE_URL is required, e.g. BASE_URL=http://127.0.0.1:3400/api node --test api.test.mjs');
}

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON response */
  }
  return { status: res.status, body: json, text };
}

// ---------------------------------------------------------------- REG (existing)

test('REG health endpoint', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body?.status, 'ok');
});

test('REG list tickets default paging', async () => {
  const r = await call('GET', '/tickets');
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 60);
  assert.equal(r.body.page, 1);
  assert.equal(r.body.pageSize, 10);
  assert.equal(r.body.items.length, 10);
  const first = r.body.items[0];
  for (const key of ['id', 'title', 'description', 'status', 'priority', 'assignee', 'createdAt', 'updatedAt', 'commentCount']) {
    assert.ok(key in first, `list item misses field ${key}`);
  }
});

test('REG filters and paging', async () => {
  const open = await call('GET', '/tickets?status=open&pageSize=50');
  assert.equal(open.status, 200);
  assert.equal(open.body.total, 20);
  assert.ok(open.body.items.every((t) => t.status === 'open'));

  const q = await call('GET', '/tickets?q=' + encodeURIComponent('登录超时') + '&pageSize=50');
  assert.equal(q.status, 200);
  assert.ok(q.body.total > 0);
  assert.ok(q.body.items.every((t) => t.title.includes('登录超时') || t.description.includes('登录超时')));

  const p1 = await call('GET', '/tickets?page=1&pageSize=10');
  const p2 = await call('GET', '/tickets?page=2&pageSize=10');
  assert.equal(p2.body.total, 60);
  assert.equal(p2.body.items.length, 10);
  assert.notEqual(p1.body.items[0].id, p2.body.items[0].id);

  const past = await call('GET', '/tickets?page=99&pageSize=10');
  assert.equal(past.body.total, 60);
  assert.deepEqual(past.body.items, []);
});

test('REG invalid queries return 400', async () => {
  assert.equal((await call('GET', '/tickets?status=bad')).status, 400);
  assert.equal((await call('GET', '/tickets?page=0')).status, 400);
  assert.equal((await call('GET', '/tickets?pageSize=51')).status, 400);
});

test('REG ticket create / read / patch / delete', async () => {
  const created = await call('POST', '/tickets', { title: 'REG 新工单', description: '描述文本' });
  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'REG 新工单');
  assert.equal(created.body.status, 'open');
  assert.equal(created.body.priority, 'medium');
  assert.equal(created.body.assignee, null);
  const id = created.body.id;

  const one = await call('GET', `/tickets/${id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.title, 'REG 新工单');
  assert.deepEqual(one.body.comments, []);

  const patched = await call('PATCH', `/tickets/${id}`, { status: 'in_progress', assignee: 'alice' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.status, 'in_progress');
  assert.equal(patched.body.assignee, 'alice');

  const bad = await call('POST', '/tickets', { title: '   ' });
  assert.equal(bad.status, 400);

  const del = await call('DELETE', `/tickets/${id}`);
  assert.equal(del.status, 204);
  assert.equal((await call('GET', `/tickets/${id}`)).status, 404);
});

test('REG comments add and list', async () => {
  const added = await call('POST', '/tickets/5/comments', { author: 'alice', body: 'REG 评论' });
  assert.equal(added.status, 201);
  assert.equal(added.body.ticketId, 5);
  assert.equal(added.body.body, 'REG 评论');

  const list = await call('GET', '/tickets/5/comments');
  assert.equal(list.status, 200);
  assert.ok(list.body.some((c) => c.id === added.body.id && c.body === 'REG 评论'));

  assert.equal((await call('POST', '/tickets/5/comments', { author: '', body: 'x' })).status, 400);
});

test('REG unknown ticket returns 404', async () => {
  assert.equal((await call('GET', '/tickets/999999')).status, 404);
  assert.equal((await call('PATCH', '/tickets/999999', { status: 'open' })).status, 404);
  assert.equal((await call('GET', '/tickets/999999/comments')).status, 404);
});

// ---------------------------------------------------------------- NEW (task features)

test('NEW tags CRUD', async () => {
  const created = await call('POST', '/tags', { name: 'verifier-crud', color: '#AA0000' });
  assert.equal(created.status, 201);
  assert.equal(created.body.name, 'verifier-crud');
  assert.equal(created.body.color, '#aa0000');
  assert.ok(Number.isInteger(created.body.id));

  assert.equal((await call('POST', '/tags', { name: 'VERIFIER-CRUD' })).status, 409, 'duplicate name (case-insensitive) must be 409');
  assert.equal((await call('POST', '/tags', { name: '   ' })).status, 400);
  assert.equal((await call('POST', '/tags', { name: 'x', color: 'red' })).status, 400);

  const list = await call('GET', '/tags');
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.body));
  assert.ok(list.body.some((t) => t.name === 'verifier-crud' && t.ticketCount === 0));

  assert.equal((await call('DELETE', `/tags/${created.body.id}`)).status, 204);
  assert.equal((await call('DELETE', `/tags/${created.body.id}`)).status, 404);
  const list2 = await call('GET', '/tags');
  assert.ok(!list2.body.some((t) => t.id === created.body.id));
});

test('NEW tags attach and detach on a ticket', async () => {
  const tag = (await call('POST', '/tags', { name: 'verifier-attach' })).body;
  const before = await call('GET', '/tickets/6');
  assert.equal(before.status, 200);
  assert.deepEqual(before.body.tags, [], 'ticket detail must include tags: []');

  const attached = await call('POST', '/tickets/6/tags', { tagId: tag.id, actor: 'verifier' });
  assert.equal(attached.status, 200);
  assert.ok(attached.body.tags.some((t) => t.id === tag.id));

  const again = await call('POST', '/tickets/6/tags', { tagId: tag.id });
  assert.equal(again.status, 200);
  assert.equal(again.body.tags.filter((t) => t.id === tag.id).length, 1, 'attach must be idempotent');

  assert.equal((await call('POST', '/tickets/6/tags', { tagId: 987654 })).status, 404);
  assert.equal((await call('POST', '/tickets/987654/tags', { tagId: tag.id })).status, 404);
  assert.equal((await call('POST', '/tickets/6/tags', { tagId: 'x' })).status, 400);

  const detached = await call('DELETE', `/tickets/6/tags/${tag.id}`);
  assert.equal(detached.status, 200);
  assert.ok(!detached.body.tags.some((t) => t.id === tag.id));
  assert.equal((await call('DELETE', `/tickets/6/tags/${tag.id}`)).status, 200, 'detach must be idempotent');
});

test('NEW tag filter combined with q and status', async () => {
  const tag = (await call('POST', '/tags', { name: 'verifier-combo' })).body;
  await call('POST', '/tickets/7/tags', { tagId: tag.id });
  await call('POST', '/tickets/8/tags', { tagId: tag.id });

  const byTag = await call('GET', '/tickets?tag=verifier-combo&pageSize=50');
  assert.equal(byTag.status, 200);
  assert.equal(byTag.body.total, 2);
  assert.deepEqual(byTag.body.items.map((x) => x.id).sort((a, b) => a - b), [7, 8]);
  assert.ok(byTag.body.items.every((x) => Array.isArray(x.tags) && x.tags.some((g) => g.name === 'verifier-combo')));

  const byCase = await call('GET', '/tickets?tag=VERIFIER-COMBO&pageSize=50');
  assert.equal(byCase.body.total, 2, 'tag filter must be case-insensitive');

  const byStatus = await call('GET', '/tickets?tag=verifier-combo&status=open&pageSize=50');
  assert.equal(byStatus.body.total, 1);
  assert.equal(byStatus.body.items[0].id, 7);

  const byQ = await call('GET', '/tickets?tag=verifier-combo&q=' + encodeURIComponent('附件上传失败') + '&pageSize=50');
  assert.equal(byQ.body.total, 1);
  assert.equal(byQ.body.items[0].id, 7);
});

test('NEW tag filter pagination and total', async () => {
  const p1 = await call('GET', '/tickets?tag=verifier-combo&pageSize=1&page=1');
  assert.equal(p1.body.total, 2);
  assert.equal(p1.body.items.length, 1);
  const p2 = await call('GET', '/tickets?tag=verifier-combo&pageSize=1&page=2');
  assert.equal(p2.body.total, 2);
  assert.equal(p2.body.items.length, 1);
  assert.notEqual(p1.body.items[0].id, p2.body.items[0].id);

  const past = await call('GET', '/tickets?tag=verifier-combo&pageSize=1&page=9');
  assert.equal(past.body.total, 2);
  assert.equal(past.body.items.length, 0);

  const unknown = await call('GET', '/tickets?tag=no-such-tag-xyz');
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.total, 0);
  assert.deepEqual(unknown.body.items, []);
});

test('NEW history on status change via PATCH', async () => {
  const before = await call('GET', '/tickets/9/history');
  assert.equal(before.status, 200);
  assert.ok(Array.isArray(before.body));
  const baseCount = before.body.filter((h) => h.action === 'status_changed').length;

  const patched = await call('PATCH', '/tickets/9', { status: 'open', actor: 'verifier-bot' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.status, 'open');

  const hist = await call('GET', '/tickets/9/history');
  const changed = hist.body.filter((h) => h.action === 'status_changed');
  assert.equal(changed.length, baseCount + 1);
  assert.equal(changed[0].fromValue, 'done');
  assert.equal(changed[0].toValue, 'open');
  assert.equal(changed[0].actor, 'verifier-bot');

  // same status again -> no new history entry
  assert.equal((await call('PATCH', '/tickets/9', { status: 'open' })).status, 200);
  const hist2 = await call('GET', '/tickets/9/history');
  assert.equal(hist2.body.filter((h) => h.action === 'status_changed').length, baseCount + 1);

  const detail = await call('GET', '/tickets/9');
  assert.ok(Array.isArray(detail.body.history), 'ticket detail must include history[]');
  assert.ok(Array.isArray(detail.body.tags), 'ticket detail must include tags[]');
  assert.ok(detail.body.history.length >= 1);
});

test('NEW history on tag add and remove, newest first', async () => {
  const tag = (await call('POST', '/tags', { name: 'verifier-hist' })).body;
  await call('POST', '/tickets/9/tags', { tagId: tag.id, actor: 'tagger' });
  let hist = (await call('GET', '/tickets/9/history')).body;
  assert.equal(hist[0].action, 'tag_added');
  assert.equal(hist[0].toValue, 'verifier-hist');
  assert.equal(hist[0].actor, 'tagger');

  await call('DELETE', `/tickets/9/tags/${tag.id}`);
  hist = (await call('GET', '/tickets/9/history')).body;
  assert.equal(hist[0].action, 'tag_removed');
  assert.equal(hist[0].fromValue, 'verifier-hist');

  for (let i = 1; i < hist.length; i++) {
    const prev = hist[i - 1];
    const cur = hist[i];
    const ordered =
      prev.createdAt > cur.createdAt || (prev.createdAt === cur.createdAt && prev.id > cur.id);
    assert.ok(ordered, 'history must be newest first (createdAt desc, id desc)');
  }
  assert.equal((await call('GET', '/tickets/999999/history')).status, 404);
});

test('NEW bulk status happy path with unchanged and notFound', async () => {
  // seeded statuses: 10 open, 11 in_progress, 12 done
  const res = await call('POST', '/tickets/bulk-status', { ids: [10, 11, 12, 999999, 10], status: 'done' });
  assert.equal(res.status, 200);
  assert.deepEqual([...res.body.updated].sort((a, b) => a - b), [10, 11]);
  assert.deepEqual(res.body.unchanged, [12]);
  assert.deepEqual(res.body.notFound, [999999]);
  assert.equal(res.body.updated.filter((x) => x === 10).length, 1, 'duplicate ids count once');

  assert.equal((await call('GET', '/tickets/10')).body.status, 'done');
  assert.equal((await call('GET', '/tickets/12')).body.status, 'done');

  const hist = (await call('GET', '/tickets/10/history')).body;
  assert.equal(hist[0].action, 'status_changed');
  assert.equal(hist[0].fromValue, 'open');
  assert.equal(hist[0].toValue, 'done');
  assert.equal(hist[0].actor, 'batch');
});

test('NEW bulk status validation and atomicity', async () => {
  assert.equal((await call('POST', '/tickets/bulk-status', { ids: [], status: 'done' })).status, 400);
  assert.equal((await call('POST', '/tickets/bulk-status', { status: 'done' })).status, 400);
  assert.equal((await call('POST', '/tickets/bulk-status', { ids: [10], status: 'nope' })).status, 400);
  assert.equal((await call('POST', '/tickets/bulk-status', { ids: ['x'], status: 'done' })).status, 400);
  assert.equal((await call('POST', '/tickets/bulk-status', { ids: [10], status: 'done', actor: 123 })).status, 400);

  const before = (await call('GET', '/tickets/13')).body.status;
  const bad = await call('POST', '/tickets/bulk-status', { ids: [13, -1], status: 'done' });
  assert.equal(bad.status, 400);
  const after = (await call('GET', '/tickets/13')).body.status;
  assert.equal(after, before, 'an invalid request must not change any ticket');
});

test('NEW bulk status with explicit actor is recorded', async () => {
  const res = await call('POST', '/tickets/bulk-status', { ids: [14], status: 'done', actor: 'bulk-master' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.updated, [14]);
  const hist = (await call('GET', '/tickets/14/history')).body;
  assert.equal(hist[0].action, 'status_changed');
  assert.equal(hist[0].actor, 'bulk-master');
  assert.equal(hist[0].fromValue, 'in_progress'); // seeded status of ticket 14
  assert.equal(hist[0].toValue, 'done');
});

test('NEW tag ticketCount and tag delete detaches from tickets', async () => {
  const tag = (await call('POST', '/tags', { name: 'verifier-count' })).body;
  await call('POST', '/tickets/15/tags', { tagId: tag.id });
  await call('POST', '/tickets/16/tags', { tagId: tag.id });

  const list = (await call('GET', '/tags')).body;
  const found = list.find((t) => t.id === tag.id);
  assert.equal(found.ticketCount, 2);

  assert.equal((await call('DELETE', `/tags/${tag.id}`)).status, 204);
  const t15 = await call('GET', '/tickets/15');
  assert.ok(!t15.body.tags.some((g) => g.id === tag.id));
  assert.equal((await call('GET', '/tickets?tag=verifier-count')).body.total, 0);
});

test('NEW performance: filtered list p95 under 500 ms', async () => {
  const tag = (await call('POST', '/tags', { name: 'verifier-perf' })).body;
  for (let i = 16; i <= 25; i++) {
    const r = await call('POST', `/tickets/${i}/tags`, { tagId: tag.id });
    assert.equal(r.status, 200);
  }
  const times = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const r = await call('GET', '/tickets?tag=verifier-perf&status=open&pageSize=10');
    times.push(performance.now() - t0);
    assert.equal(r.status, 200);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.max(0, Math.ceil(times.length * 0.95) - 1)];
  assert.ok(p95 < 500, `p95 latency too high: ${p95.toFixed(1)} ms`);

  const check = await call('GET', '/tickets?tag=verifier-perf&status=open&pageSize=50');
  // seeded status: 16,19,22,25 are 'open' and tagged
  assert.equal(check.body.total, 4);
  assert.deepEqual(check.body.items.map((x) => x.id).sort((a, b) => a - b), [16, 19, 22, 25]);
});
