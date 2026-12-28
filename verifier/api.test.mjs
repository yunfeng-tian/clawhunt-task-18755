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
 *
 * Test names, groups and counts are listed in verifier/manifest.json — run.mjs rejects
 * missing, duplicated or unexpected tests.
 *
 * New-feature tests create their own tickets and tags through the public API instead of
 * relying only on the fixed seed data (seed data is used for the regression baseline).
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

// Self-test hook: lets selftest.mjs simulate "the test program printed every PASS result and then
// died abnormally" — the verifier must reject that run (exit code 3, summary/plan missing).
after(() => {
  if (process.env.VERIFIER_SELFTEST_CRASH_AFTER_ALL_PASS === '1') {
    process.exit(3);
  }
});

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

let counter = 0;
function uid(prefix = 'x') {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

async function createTicket(payload = {}) {
  const res = await call('POST', '/tickets', {
    title: payload.title ?? `动态工单 ${uid('t')}`,
    description: payload.description ?? '动态创建的工单',
    ...payload,
  });
  assert.equal(res.status, 201, `createTicket failed: HTTP ${res.status} ${String(res.text).slice(0, 160)}`);
  return res.body;
}

async function createTag(overrides = {}) {
  const body = { name: overrides.name ?? uid('tag') };
  if ('color' in overrides) body.color = overrides.color;
  const res = await call('POST', '/tags', body);
  assert.equal(res.status, 201, `createTag failed: HTTP ${res.status} ${String(res.text).slice(0, 160)}`);
  return res.body;
}

async function attachTag(ticketId, tagId, extra = {}) {
  const res = await call('POST', `/tickets/${ticketId}/tags`, { tagId, ...extra });
  assert.equal(res.status, 200, `attachTag failed: HTTP ${res.status} ${String(res.text).slice(0, 160)}`);
  return res.body;
}

const sortedNum = (arr) => [...arr].sort((a, b) => a - b);

// ---------------------------------------------------------------- REG (existing behaviour)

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

test('REG unknown ticket returns 404', async () => {
  assert.equal((await call('GET', '/tickets/99999999')).status, 404);
  assert.equal((await call('PATCH', '/tickets/99999999', { status: 'open' })).status, 404);
  assert.equal((await call('GET', '/tickets/99999999/comments')).status, 404);
});

test('REG ticket create / read / patch / delete', async () => {
  const created = await createTicket({ title: 'REG 新工单', description: '描述文本' });
  assert.equal(created.title, 'REG 新工单');
  assert.equal(created.status, 'open');
  assert.equal(created.priority, 'medium');
  assert.equal(created.assignee, null);

  const one = await call('GET', `/tickets/${created.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.title, 'REG 新工单');
  assert.deepEqual(one.body.comments, []);

  const patched = await call('PATCH', `/tickets/${created.id}`, { status: 'in_progress', assignee: 'alice' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.status, 'in_progress');
  assert.equal(patched.body.assignee, 'alice');

  const bad = await call('POST', '/tickets', { title: '   ' });
  assert.equal(bad.status, 400);

  assert.equal((await call('DELETE', `/tickets/${created.id}`)).status, 204);
  assert.equal((await call('GET', `/tickets/${created.id}`)).status, 404);
});

test('REG comments add and list', async () => {
  const tk = await createTicket();
  const added = await call('POST', `/tickets/${tk.id}/comments`, { author: 'alice', body: 'REG 评论' });
  assert.equal(added.status, 201);
  assert.equal(added.body.ticketId, tk.id);
  assert.equal(added.body.body, 'REG 评论');

  const list = await call('GET', `/tickets/${tk.id}/comments`);
  assert.equal(list.status, 200);
  assert.ok(list.body.some((c) => c.id === added.body.id && c.body === 'REG 评论'));

  assert.equal((await call('POST', `/tickets/${tk.id}/comments`, { author: '', body: 'x' })).status, 400);
  // keep the seed totals unchanged for anything that runs later
  assert.equal((await call('DELETE', `/tickets/${tk.id}`)).status, 204);
});

// ---------------------------------------------------------------- NEW (task features)

test('NEW tags CRUD', async () => {
  const name = uid('tag');
  const created = await call('POST', '/tags', { name, color: '#AA0000' });
  assert.equal(created.status, 201);
  assert.equal(created.body.name, name);
  assert.equal(created.body.color, '#aa0000');
  assert.ok(Number.isInteger(created.body.id));

  assert.equal((await call('POST', '/tags', { name: name.toUpperCase() })).status, 409, 'duplicate name (case-insensitive) must be 409');

  const list = await call('GET', '/tags');
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.body));
  assert.ok(list.body.some((t) => t.id === created.body.id && t.ticketCount === 0));

  assert.equal((await call('DELETE', `/tags/${created.body.id}`)).status, 204);
  assert.equal((await call('DELETE', `/tags/${created.body.id}`)).status, 404);
  const list2 = await call('GET', '/tags');
  assert.ok(!list2.body.some((t) => t.id === created.body.id));

  // the default color is only used when the field is absent
  const def = await call('POST', '/tags', { name: uid('tagdef') });
  assert.equal(def.status, 201);
  assert.equal(def.body.color, '#64748b');
  await call('DELETE', `/tags/${def.body.id}`);
});

test('NEW tag validation rejects invalid name color and actor', async () => {
  // invalid names
  assert.equal((await call('POST', '/tags', { name: '   ' })).status, 400);
  assert.equal((await call('POST', '/tags', { name: 'x'.repeat(31) })).status, 400);

  // invalid colors: anything provided that is not #rrggbb must be 400 (only an absent field takes the default)
  for (const color of ['red', '#fff', '#gggggg', '', ' #aabbcc', 123, null]) {
    const r = await call('POST', '/tags', { name: uid('tagc'), color });
    assert.equal(r.status, 400, `color ${JSON.stringify(color)} must be rejected with 400, got ${r.status}`);
  }

  // valid color is normalised to lower case
  const okTag = await call('POST', '/tags', { name: uid('tagok'), color: '#AABBCC' });
  assert.equal(okTag.status, 201);
  assert.equal(okTag.body.color, '#aabbcc');

  // invalid actor on the tag endpoints and on PATCH — rejected whether or not the call changes anything
  const tk = await createTicket();
  const badActors = ['', '   ', 'x'.repeat(61), 123, null];
  for (const actor of badActors) {
    assert.equal(
      (await call('POST', `/tickets/${tk.id}/tags`, { tagId: okTag.body.id, actor })).status,
      400,
      `POST /tickets/:id/tags actor ${JSON.stringify(actor)} must be 400`,
    );
  }
  for (const actor of badActors) {
    assert.equal(
      (await call('PATCH', `/tickets/${tk.id}`, { status: 'in_progress', actor })).status,
      400,
      `PATCH ticket status+actor ${JSON.stringify(actor)} must be 400`,
    );
  }
  for (const actor of ['', 'x'.repeat(61), 123, null]) {
    assert.equal(
      (await call('PATCH', `/tickets/${tk.id}`, { title: 'renamed', actor })).status,
      400,
      `PATCH ticket title+actor ${JSON.stringify(actor)} must be 400 even without a status change`,
    );
  }
  assert.equal((await call('GET', `/tickets/${tk.id}`)).body.title !== 'renamed', true, 'a rejected PATCH must not change the ticket');

  // invalid actor in the DELETE query string
  await attachTag(tk.id, okTag.body.id);
  for (const bad of ['', 'x'.repeat(61), '   ']) {
    const r = await call('DELETE', `/tickets/${tk.id}/tags/${okTag.body.id}?actor=` + encodeURIComponent(bad));
    assert.equal(r.status, 400, `DELETE tag actor ${JSON.stringify(bad)} must be 400`);
  }
  // invalid actor on bulk-status
  for (const actor of ['', 'x'.repeat(61), 123, null]) {
    assert.equal(
      (await call('POST', '/tickets/bulk-status', { ids: [tk.id], status: 'done', actor })).status,
      400,
      `bulk-status actor ${JSON.stringify(actor)} must be 400`,
    );
  }

  await call('DELETE', `/tickets/${tk.id}`);
  await call('DELETE', `/tags/${okTag.body.id}`);
});

test('NEW tags attach and detach on a ticket', async () => {
  const tag = await createTag();
  const tk = await createTicket();
  const before = await call('GET', `/tickets/${tk.id}`);
  assert.equal(before.status, 200);
  assert.deepEqual(before.body.tags, [], 'ticket detail must include tags: []');

  const attached = await attachTag(tk.id, tag.id, { actor: 'verifier' });
  assert.ok(attached.tags.some((t) => t.id === tag.id));

  const again = await attachTag(tk.id, tag.id);
  assert.equal(again.tags.filter((t) => t.id === tag.id).length, 1, 'attach must be idempotent');

  assert.equal((await call('POST', `/tickets/${tk.id}/tags`, { tagId: 987654321 })).status, 404);
  assert.equal((await call('POST', '/tickets/987654321/tags', { tagId: tag.id })).status, 404);
  assert.equal((await call('POST', `/tickets/${tk.id}/tags`, { tagId: 'x' })).status, 400);
  assert.equal((await call('POST', `/tickets/${tk.id}/tags`, {})).status, 400);

  const detached = await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`);
  assert.equal(detached.status, 200);
  assert.ok(!detached.body.tags.some((t) => t.id === tag.id));
  assert.equal((await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`)).status, 200, 'detach must be idempotent');

  await call('DELETE', `/tickets/${tk.id}`);
  await call('DELETE', `/tags/${tag.id}`);
});

test('NEW tag filter combined with q and status', async () => {
  const tag = await createTag({ name: uid('combo') });
  const marker = uid('mk');
  const t1 = await createTicket({ title: `${marker} alpha`, status: 'open' });
  const t2 = await createTicket({ title: `${marker} beta`, status: 'in_progress' });
  const t3 = await createTicket({ title: `unrelated ${uid('mk2')}`, status: 'open' });
  await attachTag(t1.id, tag.id);
  await attachTag(t2.id, tag.id);

  const tagQ = encodeURIComponent(tag.name);
  let r = await call('GET', `/tickets?tag=${tagQ}&pageSize=50`);
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 2);
  assert.deepEqual(sortedNum(r.body.items.map((x) => x.id)), sortedNum([t1.id, t2.id]));
  assert.ok(r.body.items.every((x) => Array.isArray(x.tags) && x.tags.some((g) => g.name === tag.name)));

  // tag filter is case-insensitive
  r = await call('GET', `/tickets?tag=${encodeURIComponent(tag.name.toUpperCase())}&pageSize=50`);
  assert.equal(r.body.total, 2);

  // tag + status
  r = await call('GET', `/tickets?tag=${tagQ}&status=open&pageSize=50`);
  assert.equal(r.body.total, 1);
  assert.equal(r.body.items[0].id, t1.id);

  // tag + q
  r = await call('GET', `/tickets?tag=${tagQ}&q=${encodeURIComponent(marker)}&pageSize=50`);
  assert.equal(r.body.total, 2);
  assert.deepEqual(sortedNum(r.body.items.map((x) => x.id)), sortedNum([t1.id, t2.id]));

  // tag + q + status (all three conditions)
  r = await call('GET', `/tickets?tag=${tagQ}&status=open&q=${encodeURIComponent(marker + ' alpha')}&pageSize=50`);
  assert.equal(r.body.total, 1);
  assert.equal(r.body.items[0].id, t1.id);

  // a ticket with the right status and q but without the tag must not match
  r = await call('GET', `/tickets?tag=${tagQ}&status=open&q=${encodeURIComponent('unrelated')}&pageSize=50`);
  assert.equal(r.body.total, 0);
  assert.deepEqual(r.body.items, []);
  assert.equal(t3.id > 0, true);

  for (const t of [t1, t2, t3]) await call('DELETE', `/tickets/${t.id}`);
  await call('DELETE', `/tags/${tag.id}`);
});

test('NEW tag filter pagination and total', async () => {
  const tag = await createTag();
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const tk = await createTicket();
    await attachTag(tk.id, tag.id);
    ids.push(tk.id);
  }
  const tagQ = encodeURIComponent(tag.name);
  const p1 = await call('GET', `/tickets?tag=${tagQ}&pageSize=1&page=1`);
  assert.equal(p1.body.total, 3);
  assert.equal(p1.body.items.length, 1);
  const p2 = await call('GET', `/tickets?tag=${tagQ}&pageSize=1&page=2`);
  assert.equal(p2.body.total, 3);
  assert.equal(p2.body.items.length, 1);
  assert.notEqual(p1.body.items[0].id, p2.body.items[0].id);
  const p3 = await call('GET', `/tickets?tag=${tagQ}&pageSize=1&page=3`);
  assert.equal(p3.body.items.length, 1);
  const seen = [p1.body.items[0].id, p2.body.items[0].id, p3.body.items[0].id];
  assert.deepEqual(sortedNum(seen), sortedNum(ids));

  const past = await call('GET', `/tickets?tag=${tagQ}&pageSize=1&page=9`);
  assert.equal(past.body.total, 3);
  assert.equal(past.body.items.length, 0);

  const unknown = await call('GET', '/tickets?tag=no-such-tag-xyz-12345');
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.total, 0);
  assert.deepEqual(unknown.body.items, []);

  for (const id of ids) await call('DELETE', `/tickets/${id}`);
  await call('DELETE', `/tags/${tag.id}`);
});

test('NEW list order and tags order', async () => {
  // ticket list: createdAt DESC, id DESC (newest created first)
  const a = await createTicket();
  const b = await createTicket();
  const c = await createTicket();
  const list = await call('GET', '/tickets?pageSize=3&page=1');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.slice(0, 3).map((t) => t.id), [c.id, b.id, a.id], 'list must be newest first (createdAt DESC, id DESC)');

  // tags of a ticket are sorted by name (case-insensitive)
  const zz = await createTag({ name: 'Zz' + uid('ord') });
  const aa = await createTag({ name: 'aa' + uid('ord') });
  await attachTag(a.id, zz.id);
  await attachTag(a.id, aa.id);
  const detail = await call('GET', `/tickets/${a.id}`);
  assert.equal(detail.body.tags.length, 2);
  assert.equal(detail.body.tags[0].id, aa.id, 'tags must be sorted by name (case-insensitive ascending)');
  assert.equal(detail.body.tags[1].id, zz.id);

  // GET /api/tags is sorted by name as well
  const allTags = await call('GET', '/tags');
  const names = allTags.body.map((t) => t.name.toLowerCase());
  assert.deepEqual(names, [...names].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)), 'GET /tags must be sorted by name (case-insensitive)');

  for (const t of [a, b, c]) await call('DELETE', `/tickets/${t.id}`);
  await call('DELETE', `/tags/${zz.id}`);
  await call('DELETE', `/tags/${aa.id}`);
});

test('NEW history on status change via PATCH', async () => {
  const tk = await createTicket({ status: 'open' });
  let hist = await call('GET', `/tickets/${tk.id}/history`);
  assert.equal(hist.status, 200);
  assert.deepEqual(hist.body, []);

  const patched = await call('PATCH', `/tickets/${tk.id}`, { status: 'in_progress', actor: 'verifier-bot' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.status, 'in_progress');

  hist = await call('GET', `/tickets/${tk.id}/history`);
  assert.equal(hist.body.length, 1);
  assert.equal(hist.body[0].action, 'status_changed');
  assert.equal(hist.body[0].ticketId, tk.id);
  assert.equal(hist.body[0].fromValue, 'open');
  assert.equal(hist.body[0].toValue, 'in_progress');
  assert.equal(hist.body[0].actor, 'verifier-bot');
  assert.equal(typeof hist.body[0].id, 'number');
  assert.equal(typeof hist.body[0].createdAt, 'string');

  // same status again -> no new history entry
  assert.equal((await call('PATCH', `/tickets/${tk.id}`, { status: 'in_progress' })).status, 200);
  hist = await call('GET', `/tickets/${tk.id}/history`);
  assert.equal(hist.body.length, 1);

  // detail includes tags[] and history[]
  const detail = await call('GET', `/tickets/${tk.id}`);
  assert.ok(Array.isArray(detail.body.tags));
  assert.ok(Array.isArray(detail.body.history));
  assert.equal(detail.body.history.length, 1);

  // default actor is "system"
  assert.equal((await call('PATCH', `/tickets/${tk.id}`, { status: 'done' })).status, 200);
  hist = await call('GET', `/tickets/${tk.id}/history`);
  assert.equal(hist.body[0].toValue, 'done');
  assert.equal(hist.body[0].actor, 'system');

  assert.equal((await call('GET', '/tickets/99999999/history')).status, 404);

  await call('DELETE', `/tickets/${tk.id}`);
});

test('NEW history on tag add and remove, newest first', async () => {
  const tag = await createTag();
  const tk = await createTicket();

  await attachTag(tk.id, tag.id, { actor: 'tagger' });
  let hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].action, 'tag_added');
  assert.equal(hist[0].fromValue, null);
  assert.equal(hist[0].toValue, tag.name);
  assert.equal(hist[0].actor, 'tagger');

  await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`);
  hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist.length, 2);
  assert.equal(hist[0].action, 'tag_removed');
  assert.equal(hist[0].fromValue, tag.name);
  assert.equal(hist[0].toValue, null);
  assert.equal(hist[0].actor, 'system');

  // explicit actor on the DELETE query string
  await attachTag(tk.id, tag.id);
  await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}?actor=` + encodeURIComponent('deleter'));
  hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist[0].action, 'tag_removed');
  assert.equal(hist[0].actor, 'deleter');

  // newest first: createdAt DESC, id DESC
  assert.ok(hist.length >= 3);
  for (let i = 1; i < hist.length; i++) {
    const prev = hist[i - 1];
    const cur = hist[i];
    const ordered = prev.createdAt > cur.createdAt || (prev.createdAt === cur.createdAt && prev.id > cur.id);
    assert.ok(ordered, 'history must be newest first (createdAt DESC, id DESC)');
  }

  await call('DELETE', `/tickets/${tk.id}`);
  await call('DELETE', `/tags/${tag.id}`);
});

test('NEW history idempotency', async () => {
  const tag = await createTag();
  const tk = await createTicket({ status: 'open' });

  await attachTag(tk.id, tag.id);
  await attachTag(tk.id, tag.id);
  await attachTag(tk.id, tag.id);
  let hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist.length, 1, 'repeated attach must not add history entries');

  await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`);
  await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`);
  await call('DELETE', `/tickets/${tk.id}/tags/${tag.id}`);
  hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist.length, 2, 'repeated detach must not add history entries');
  assert.equal(hist.filter((h) => h.action === 'tag_removed').length, 1);

  // a PATCH without an actual status change adds nothing
  await call('PATCH', `/tickets/${tk.id}`, { status: 'open' });
  hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist.length, 2);

  await call('DELETE', `/tickets/${tk.id}`);
  await call('DELETE', `/tags/${tag.id}`);
});

test('NEW bulk status happy path with unchanged and notFound', async () => {
  const a = await createTicket({ status: 'open' });
  const b = await createTicket({ status: 'in_progress' });
  const c = await createTicket({ status: 'done' });
  const res = await call('POST', '/tickets/bulk-status', { ids: [a.id, b.id, c.id, 99999999, a.id], status: 'done' });
  assert.equal(res.status, 200);
  // TASK.md F3: each result array keeps the input order (ids: a, b, c, 99999999, a -> duplicate a counts once)
  assert.deepEqual(res.body.updated, [a.id, b.id], 'updated must keep the input order');
  assert.deepEqual(res.body.unchanged, [c.id]);
  assert.deepEqual(res.body.notFound, [99999999]);
  assert.equal(new Set(res.body.updated).size, res.body.updated.length, 'updated must not contain duplicates');

  assert.equal((await call('GET', `/tickets/${a.id}`)).body.status, 'done');
  assert.equal((await call('GET', `/tickets/${b.id}`)).body.status, 'done');
  assert.equal((await call('GET', `/tickets/${c.id}`)).body.status, 'done');

  const ha = (await call('GET', `/tickets/${a.id}/history`)).body;
  assert.equal(ha.length, 1);
  assert.equal(ha[0].action, 'status_changed');
  assert.equal(ha[0].fromValue, 'open');
  assert.equal(ha[0].toValue, 'done');
  assert.equal(ha[0].actor, 'batch');

  const hc = (await call('GET', `/tickets/${c.id}/history`)).body;
  assert.equal(hc.length, 0, 'an unchanged ticket must not get a history entry');

  for (const t of [a, b, c]) await call('DELETE', `/tickets/${t.id}`);
});

test('NEW bulk status mixed original statuses', async () => {
  const t1 = await createTicket({ status: 'open' });
  const t2 = await createTicket({ status: 'in_progress' });
  const t3 = await createTicket({ status: 'done' });
  const t4 = await createTicket({ status: 'open' });

  const res = await call('POST', '/tickets/bulk-status', { ids: [t1.id, t2.id, t3.id, t4.id], status: 'in_progress' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.updated, [t1.id, t3.id, t4.id], 'updated must keep the input order');
  assert.deepEqual(res.body.unchanged, [t2.id]);

  // each changed ticket records the transition from its own previous status
  const expectFrom = [
    [t1, 'open'],
    [t3, 'done'],
    [t4, 'open'],
  ];
  for (const [tk, from] of expectFrom) {
    const hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
    assert.equal(hist.length, 1);
    assert.equal(hist[0].fromValue, from);
    assert.equal(hist[0].toValue, 'in_progress');
  }
  assert.equal((await call('GET', `/tickets/${t2.id}/history`)).body.length, 0);

  // send them back to their original mixed statuses (like an undo) -> history grows
  const back1 = await call('POST', '/tickets/bulk-status', { ids: [t1.id, t4.id], status: 'open' });
  const back2 = await call('POST', '/tickets/bulk-status', { ids: [t3.id], status: 'done' });
  assert.equal(back1.status, 200);
  assert.equal(back2.status, 200);
  assert.deepEqual(back1.body.updated, [t1.id, t4.id], 'updated must keep the input order');
  assert.deepEqual(back2.body.updated, [t3.id]);
  assert.equal((await call('GET', `/tickets/${t1.id}`)).body.status, 'open');
  assert.equal((await call('GET', `/tickets/${t3.id}`)).body.status, 'done');
  assert.equal((await call('GET', `/tickets/${t1.id}/history`)).body.length, 2);
  assert.equal((await call('GET', `/tickets/${t3.id}/history`)).body[0].fromValue, 'in_progress');
  assert.equal((await call('GET', `/tickets/${t3.id}/history`)).body[0].toValue, 'done');

  for (const t of [t1, t2, t3, t4]) await call('DELETE', `/tickets/${t.id}`);
});

test('NEW bulk status validation and atomicity', async () => {
  const tk = await createTicket({ status: 'open' });
  const badBodies = [
    { ids: [], status: 'done' },
    { status: 'done' },
    { ids: 'x', status: 'done' },
    { ids: [tk.id], status: 'nope' },
    { ids: ['x'], status: 'done' },
    { ids: [1.5], status: 'done' },
    { ids: [0], status: 'done' },
    { ids: [-1], status: 'done' },
    { ids: [tk.id], status: 'done', actor: 123 },
    { ids: [tk.id], status: 'done', actor: '' },
    { ids: [tk.id], status: 'done', actor: 'x'.repeat(61) },
  ];
  for (const body of badBodies) {
    const r = await call('POST', '/tickets/bulk-status', body);
    assert.equal(r.status, 400, `bulk-status ${JSON.stringify(body)} must be 400, got ${r.status}`);
  }

  // atomic: a request with one valid and one invalid id changes nothing
  const bad = await call('POST', '/tickets/bulk-status', { ids: [tk.id, -1], status: 'done' });
  assert.equal(bad.status, 400);
  assert.equal((await call('GET', `/tickets/${tk.id}`)).body.status, 'open', 'a rejected bulk request must not change any ticket');
  assert.equal((await call('GET', `/tickets/${tk.id}/history`)).body.length, 0, 'a rejected bulk request must not add history');

  await call('DELETE', `/tickets/${tk.id}`);
});

test('NEW bulk status with explicit actor is recorded', async () => {
  const tk = await createTicket({ status: 'open' });
  const res = await call('POST', '/tickets/bulk-status', { ids: [tk.id], status: 'done', actor: 'bulk-master' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.updated, [tk.id]);
  const hist = (await call('GET', `/tickets/${tk.id}/history`)).body;
  assert.equal(hist[0].action, 'status_changed');
  assert.equal(hist[0].actor, 'bulk-master');
  assert.equal(hist[0].fromValue, 'open');
  assert.equal(hist[0].toValue, 'done');
  await call('DELETE', `/tickets/${tk.id}`);
});

test('NEW tag ticketCount and tag delete detaches from tickets', async () => {
  const tag = await createTag();
  const t1 = await createTicket();
  const t2 = await createTicket();
  await attachTag(t1.id, tag.id);
  await attachTag(t2.id, tag.id);

  const list = (await call('GET', '/tags')).body;
  const found = list.find((t) => t.id === tag.id);
  assert.equal(found.ticketCount, 2);

  assert.equal((await call('DELETE', `/tags/${tag.id}`)).status, 204);
  const back = await call('GET', `/tickets/${t1.id}`);
  assert.ok(!back.body.tags.some((g) => g.id === tag.id));
  assert.equal((await call('GET', `/tickets?tag=${encodeURIComponent(tag.name)}`)).body.total, 0);

  await call('DELETE', `/tickets/${t1.id}`);
  await call('DELETE', `/tickets/${t2.id}`);
});

test('NEW performance: filtered list p95 under 500 ms', async () => {
  const tag = await createTag();
  const tagQ = encodeURIComponent(tag.name);
  const statuses = ['open', 'in_progress', 'done'];
  const created = [];
  for (let i = 0; i < 12; i++) {
    const tk = await createTicket({ status: statuses[i % 3] });
    await attachTag(tk.id, tag.id);
    created.push(tk.id);
  }

  const times = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const r = await call('GET', `/tickets?tag=${tagQ}&status=open&pageSize=10`);
    times.push(performance.now() - t0);
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 4);
  }
  const sorted = [...times].sort((a, b) => a - b);
  const p95 = sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)];
  const max = sorted[sorted.length - 1];
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  // printed for the verification log (TAP shows stdout lines prefixed with "#")
  console.log(`[PERF] filtered-list p95_ms=${p95.toFixed(2)} mean_ms=${mean.toFixed(2)} max_ms=${max.toFixed(2)} n=${times.length}`);
  assert.ok(p95 < 500, `p95 latency too high: ${p95.toFixed(1)} ms`);

  for (const id of created) await call('DELETE', `/tickets/${id}`);
  await call('DELETE', `/tags/${tag.id}`);
});
