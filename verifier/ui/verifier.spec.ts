/**
 * Black-box UI verifier (Angular TestBed + HttpTestingController, jsdom via `ng test`).
 *
 * It is copied into <workspace>/frontend/src/app/__verifier__/verifier.spec.ts by run.mjs
 * and talks to the components only through the DOM (aria-labels / data-testid) and the
 * HTTP layer — never through component fields or private methods, so any implementation
 * that renders the same contract passes.
 *
 * Names: "UI-REG ..." must pass on the initial workspace as well;
 *        "UI-NEW ..." describes the new features and fails on the initial workspace.
 * The exact list of test names is in verifier/manifest.json.
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterAll } from 'vitest';
import { TicketDetailComponent } from '../ticket-detail/ticket-detail';
import { TicketListComponent } from '../ticket-list/ticket-list';

// Self-test hooks (used only by verifier/selftest.mjs, never set during a normal run):
//   VERIFIER_SELFTEST_UI_EXIT_NONZERO=1 -> every [VERIFIER] line is printed as PASS, then the test
//       runner fails after the last test — the verifier must reject that run.
//   VERIFIER_SELFTEST_UI_TYPEERROR=1 -> every UI-NEW test dies with an unexpected TypeError instead
//       of an assertion failure (baseline must reject it as a non-assertion failure).
afterAll(() => {
  const env = ((globalThis as any).process?.env ?? {}) as Record<string, string | undefined>;
  if (env['VERIFIER_SELFTEST_UI_EXIT_NONZERO'] === '1') {
    throw new Error('selftest: simulated runner failure after all tests reported PASS');
  }
});

function report(name: string, ok: boolean, detail = ''): void {
  // eslint-disable-next-line no-console
  console.log(`[VERIFIER] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

async function verify(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    const env = ((globalThis as any).process?.env ?? {}) as Record<string, string | undefined>;
    if (env['VERIFIER_SELFTEST_UI_TYPEERROR'] === '1' && name.startsWith('UI-NEW')) {
      // Self-test hook only (verifier/selftest.mjs): make a new-feature UI test die with an
      // unexpected runtime error instead of an assertion failure.
      throw new TypeError('selftest: unexpected runtime TypeError in a new-feature UI test');
    }
    await fn();
    report(name, true);
  } catch (e) {
    const err = e as Error;
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(e);
    report(name, false, detail);
    throw e;
  }
}

function ticket(id: number, title: string, status: string, tags: unknown[] = []) {
  return {
    id,
    title,
    description: 'desc ' + id,
    status,
    priority: 'medium',
    assignee: 'alice',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    commentCount: 0,
    tags,
  };
}

function listResponse(items: unknown[], total = items.length, page = 1) {
  return { items, total, page, pageSize: 10 };
}

/**
 * HTTP responses are parsed JSON: every response handed to the component is a fresh object graph
 * (never a shared reference the test mutates afterwards). This mirrors what a real backend does
 * and keeps the component's signal updates observable.
 */
function json<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setupList() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [TicketListComponent],
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(TicketListComponent);
  const http = TestBed.inject(HttpTestingController);
  return { fixture, http, root: () => fixture.nativeElement as HTMLElement };
}

function setupDetail(ticketId: string) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [TicketDetailComponent],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: ticketId }) } } },
    ],
  });
  const fixture = TestBed.createComponent(TicketDetailComponent);
  const http = TestBed.inject(HttpTestingController);
  return { fixture, http, root: () => fixture.nativeElement as HTMLElement };
}

/** Flush the initial requests of the list page: GET /api/tickets (+ optional GET /api/tags). */
function flushListInitial(http: HttpTestingController, listBody: any, tagsBody: any = []) {
  const reqs = http.match((r) => r.url === '/api/tickets' || r.url === '/api/tags');
  expect(reqs.length).toBeGreaterThan(0);
  for (const req of reqs) {
    if (req.request.url === '/api/tags') req.flush(tagsBody);
    else req.flush(listBody);
  }
}

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const all = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
  const found = all.find((b) => (b.textContent ?? '').trim().includes(text));
  expect(found, `button containing "${text}"`).toBeTruthy();
  return found as HTMLButtonElement;
}

/**
 * The bulk-status request body must carry the given ids (order-insensitive) and status.
 * Extra optional fields (e.g. an actor the UI chooses to send) are allowed.
 */
function expectBulkBody(req: { request: { body: any } }, ids: number[], status: string) {
  const body = req.request.body;
  expect(body).toBeTruthy();
  expect(Array.isArray(body.ids)).toBe(true);
  expect([...body.ids].sort((a: number, b: number) => a - b)).toEqual([...ids].sort((a: number, b: number) => a - b));
  expect(body.status).toBe(status);
  if (body.actor !== undefined) expect(typeof body.actor).toBe('string');
}

/**
 * Drain the undo requests the component issues. Per TASK.md (F5 item 3) the undo goes through the
 * documented bulk-status contract: `POST /api/tickets/bulk-status` with `{ ids, status }` (once per
 * original-status group when the tickets had different original statuses). Requests may be sent
 * serially (one after the other) or in parallel — both are accepted; per-ticket PATCH is NOT part of
 * the undo contract. Each request is applied to the local `status` model and flushed.
 * Returns how many requests were handled.
 */
function drainTicketMutations(http: HttpTestingController, status: Record<number, string>): number {
  let handled = 0;
  for (let round = 0; round < 30; round++) {
    const reqs = http.match((r) => r.url === '/api/tickets/bulk-status' && r.method === 'POST');
    if (reqs.length === 0) break;
    for (const req of reqs) {
      handled += 1;
      const body = req.request.body ?? {};
      expect(Array.isArray(body.ids), 'undo must POST /api/tickets/bulk-status with { ids, status }').toBe(true);
      expect(body.ids.length, 'undo bulk-status ids must not be empty').toBeGreaterThan(0);
      expect(['open', 'in_progress', 'done']).toContain(body.status);
      const ids: number[] = body.ids.map((x: unknown) => Number(x));
      const updated = ids.filter((id) => status[id] !== undefined && status[id] !== body.status);
      const unchanged = ids.filter((id) => status[id] === body.status);
      const notFound = ids.filter((id) => status[id] === undefined);
      for (const id of ids) {
        if (status[id] !== undefined) status[id] = body.status;
      }
      req.flush({ updated, unchanged, notFound });
    }
  }
  return handled;
}

/**
 * After a tag mutation the implementation may update locally (no further request) or refresh
 * whatever it needs (detail, history, tag list). Flush all such follow-up GETs, if any.
 */
function drainDetailFollowUps(
  http: HttpTestingController,
  detail: () => any,
  allTags: () => unknown[],
  ticketId = 1,
): number {
  let handled = 0;
  for (let round = 0; round < 10; round++) {
    const reqs = http.match(
      (r) =>
        (r.url === `/api/tickets/${ticketId}` && r.method === 'GET') ||
        (r.url === `/api/tickets/${ticketId}/history` && r.method === 'GET') ||
        (r.url === '/api/tags' && r.method === 'GET'),
    );
    if (reqs.length === 0) break;
    for (const req of reqs) {
      handled += 1;
      if (req.request.url === '/api/tags') req.flush(json(allTags()));
      else if (req.request.url.endsWith('/history')) req.flush(json(detail().history ?? []));
      else req.flush(json(detail()));
    }
  }
  return handled;
}

describe('verifier: existing behaviour (UI-REG)', () => {
  it('UI-REG list renders tickets and filters by status via the DOM', async () => {
    await verify('UI-REG list renders tickets and filters by status', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();
      flushListInitial(http, listResponse([ticket(1, '登录超时 #1', 'open')]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root().textContent).toContain('登录超时 #1');

      const select = root().querySelector('select[aria-label="按状态筛选"]') as HTMLSelectElement;
      expect(select).toBeTruthy();
      select.value = 'open';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();

      const filtered = http.expectOne((r) => r.url === '/api/tickets' && r.params.get('status') === 'open');
      expect(filtered.request.params.get('page')).toBe('1');
      filtered.flush(listResponse([]));
      await fixture.whenStable();
    });
  });

  it('UI-REG search input sends q and resets to page 1', async () => {
    await verify('UI-REG search input sends q and resets to page 1', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();
      flushListInitial(http, listResponse([ticket(1, 'A', 'open')]));
      await fixture.whenStable();
      fixture.detectChanges();

      const input = root().querySelector('input[type="search"]') as HTMLInputElement;
      expect(input).toBeTruthy();
      input.value = '超时';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();

      const req = http.expectOne((r) => r.url === '/api/tickets' && r.params.get('q') === '超时');
      expect(req.request.params.get('page')).toBe('1');
      req.flush(listResponse([]));
      await fixture.whenStable();
    });
  });

  it('UI-REG detail renders the ticket and its comments', async () => {
    await verify('UI-REG detail renders the ticket and its comments', async () => {
      const { fixture, http, root } = setupDetail('1');
      await fixture.whenStable();

      const reqs = http.match((r) => r.url === '/api/tickets/1' || r.url === '/api/tags');
      expect(reqs.length).toBeGreaterThan(0);
      for (const req of reqs) {
        if (req.request.url === '/api/tags') req.flush([]);
        else
          req.flush({
            ...ticket(1, '登录超时 #1', 'open'),
            comments: [
              { id: 11, ticketId: 1, author: 'alice', body: '评论内容一', createdAt: '2026-01-01T00:00:00.000Z' },
            ],
            history: [],
          });
      }
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root().textContent).toContain('登录超时 #1');
      expect(root().textContent).toContain('评论内容一');
    });
  });
});

describe('verifier: new features (UI-NEW)', () => {
  it('UI-NEW list renders tag chips and filters by tag', async () => {
    await verify('UI-NEW list renders tag chips and filters by tag', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();
      flushListInitial(http, listResponse([ticket(1, '登录超时 #1', 'open')]), [
        { id: 1, name: 'bug', color: '#ff0000', ticketCount: 1 },
        { id: 2, name: 'ui', color: '#0000ff', ticketCount: 0 },
      ]);
      await fixture.whenStable();
      fixture.detectChanges();

      const chip = root().querySelector('[data-testid="tag-chip-bug"]') as HTMLButtonElement;
      expect(chip).toBeTruthy();
      chip.click();
      await fixture.whenStable();

      const filtered = http.expectOne((r) => r.url === '/api/tickets' && r.params.get('tag') === 'bug');
      expect(filtered.request.params.get('page')).toBe('1');
      filtered.flush(listResponse([]));
      await fixture.whenStable();
      fixture.detectChanges();

      const chipAgain = root().querySelector('[data-testid="tag-chip-bug"]') as HTMLButtonElement;
      chipAgain.click();
      await fixture.whenStable();

      const cleared = http.expectOne((r) => r.url === '/api/tickets' && !r.params.has('tag'));
      cleared.flush(listResponse([ticket(1, '登录超时 #1', 'open')]));
      await fixture.whenStable();
    });
  });

  it('UI-NEW list bulk status change and undo (mixed original statuses)', async () => {
    await verify('UI-NEW list bulk status change and undo (mixed original statuses)', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();
      flushListInitial(http, listResponse([ticket(1, 'A', 'open'), ticket(2, 'B', 'in_progress')]), []);
      await fixture.whenStable();
      fixture.detectChanges();

      /** Server-side status model; the undo is judged by these final values. */
      const status: Record<number, string> = { 1: 'open', 2: 'in_progress' };

      const cb1 = root().querySelector('[data-testid="ticket-select-1"]') as HTMLInputElement;
      const cb2 = root().querySelector('[data-testid="ticket-select-2"]') as HTMLInputElement;
      expect(cb1 && cb2).toBeTruthy();
      cb1.checked = true;
      cb1.dispatchEvent(new Event('change'));
      cb2.checked = true;
      cb2.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();

      const statusSelect = root().querySelector('[data-testid="bulk-status-select"]') as HTMLSelectElement;
      expect(statusSelect).toBeTruthy();
      statusSelect.value = 'done';
      statusSelect.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();

      const applyBtn = root().querySelector('[data-testid="bulk-apply"]') as HTMLButtonElement;
      expect(applyBtn).toBeTruthy();
      expect(applyBtn.disabled).toBe(false);
      applyBtn.click();
      await fixture.whenStable();

      const bulk = http.expectOne((r) => r.url === '/api/tickets/bulk-status' && r.method === 'POST');
      expectBulkBody(bulk, [1, 2], 'done');
      status[1] = 'done';
      status[2] = 'done';
      bulk.flush({ updated: [1, 2], unchanged: [], notFound: [] });
      await fixture.whenStable();

      const reload = http.expectOne((r) => r.url === '/api/tickets' && r.method === 'GET');
      reload.flush(listResponse([ticket(1, 'A', status[1]), ticket(2, 'B', status[2])]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect((root().querySelector('[data-testid="bulk-result"]') as HTMLElement).textContent).toContain('已更新 2');

      // ---- undo: tickets had DIFFERENT original statuses. TASK.md F5 item 3: the undo restores the
      // previous statuses through POST /api/tickets/bulk-status (one call per original-status group is
      // fine); serial or parallel requests are both accepted, the restored statuses decide.
      const undoBtn = root().querySelector('[data-testid="bulk-undo"]') as HTMLButtonElement;
      expect(undoBtn).toBeTruthy();
      expect(undoBtn.disabled).toBe(false);
      undoBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      const handled = drainTicketMutations(http, status);
      expect(handled, 'undo must issue at least one POST /api/tickets/bulk-status').toBeGreaterThan(0);
      expect(
        http.match((r) => /^\/api\/tickets\/\d+$/.test(r.url) && r.method === 'PATCH').length,
        'undo must use the bulk-status contract instead of per-ticket PATCH',
      ).toBe(0);
      await fixture.whenStable();
      fixture.detectChanges();

      // an implementation may also reload the list after the undo completes
      for (let round = 0; round < 5; round++) {
        const reloads = http.match((r) => r.url === '/api/tickets' && r.method === 'GET');
        if (reloads.length === 0) break;
        for (const r of reloads) {
          r.flush(listResponse([ticket(1, 'A', status[1]), ticket(2, 'B', status[2])]));
        }
        await fixture.whenStable();
        fixture.detectChanges();
      }

      expect(status[1], 'undo must restore ticket 1 to its original status').toBe('open');
      expect(status[2], 'undo must restore ticket 2 to its original status').toBe('in_progress');
      expect((root().querySelector('[data-testid="bulk-result"]') as HTMLElement).textContent).toContain('已撤销');
    });
  });

  it('UI-NEW selection is cleared on page change and filter change', async () => {
    await verify('UI-NEW selection is cleared on page change and filter change', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();
      flushListInitial(
        http,
        listResponse([ticket(1, 'A', 'open'), ticket(2, 'B', 'open')], 13, 1),
        [{ id: 1, name: 'bug', color: '#ff0000', ticketCount: 1 }],
      );
      await fixture.whenStable();
      fixture.detectChanges();

      const selectedText = () => (root().textContent ?? '').replace(/\s+/g, ' ');
      const applyBtn = () => root().querySelector('[data-testid="bulk-apply"]') as HTMLButtonElement;

      // select row 1 -> selection is non-empty and apply is enabled
      const cb1 = root().querySelector('[data-testid="ticket-select-1"]') as HTMLInputElement;
      expect(cb1).toBeTruthy();
      cb1.checked = true;
      cb1.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 1 条');
      expect(applyBtn().disabled).toBe(false);

      // ---- page change clears the selection
      buttonByText(root(), '下一页').click();
      await fixture.whenStable();
      const page2 = http.expectOne((r) => r.url === '/api/tickets' && r.params.get('page') === '2');
      page2.flush(listResponse([ticket(11, 'K', 'open'), ticket(12, 'L', 'open')], 13, 2));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 0 条');
      expect(applyBtn().disabled).toBe(true);

      // ---- filter change (status) clears the selection
      const cb11 = root().querySelector('[data-testid="ticket-select-11"]') as HTMLInputElement;
      expect(cb11).toBeTruthy();
      cb11.checked = true;
      cb11.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 1 条');

      const statusSelect = root().querySelector('select[aria-label="按状态筛选"]') as HTMLSelectElement;
      statusSelect.value = 'open';
      statusSelect.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      const filtered = http.expectOne(
        (r) => r.url === '/api/tickets' && r.params.get('status') === 'open' && r.params.get('page') === '1',
      );
      filtered.flush(listResponse([ticket(1, 'A', 'open'), ticket(2, 'B', 'open')], 2, 1));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 0 条');
      expect(applyBtn().disabled).toBe(true);

      // ---- filter change (tag) clears the selection
      const cb1b = root().querySelector('[data-testid="ticket-select-1"]') as HTMLInputElement;
      expect(cb1b).toBeTruthy();
      cb1b.checked = true;
      cb1b.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 1 条');

      const chip = root().querySelector('[data-testid="tag-chip-bug"]') as HTMLButtonElement;
      expect(chip).toBeTruthy();
      chip.click();
      await fixture.whenStable();
      const tagReq = http.expectOne(
        (r) => r.url === '/api/tickets' && r.params.get('tag') === 'bug' && r.params.get('page') === '1',
      );
      tagReq.flush(listResponse([ticket(1, 'A', 'open')], 1, 1));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(selectedText()).toContain('已选 0 条');
      expect(applyBtn().disabled).toBe(true);
    });
  });

  it('UI-NEW detail shows tags and history, adds and removes a tag', async () => {
    await verify('UI-NEW detail shows tags and history, adds and removes a tag', async () => {
      const { fixture, http, root } = setupDetail('1');
      await fixture.whenStable();

      const detail: any = {
        ...ticket(1, '登录超时 #1', 'open', [{ id: 5, name: 'bug', color: '#ff0000' }]),
        comments: [],
        history: [
          {
            id: 2,
            ticketId: 1,
            action: 'status_changed',
            fromValue: 'open',
            toValue: 'in_progress',
            actor: 'alice',
            createdAt: '2026-01-02T00:00:00.000Z',
          },
          {
            id: 1,
            ticketId: 1,
            action: 'tag_added',
            fromValue: null,
            toValue: 'bug',
            actor: 'bob',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      };
      const allTags = [
        { id: 5, name: 'bug', color: '#ff0000' },
        { id: 6, name: 'ui', color: '#0000ff' },
      ];

      const firstReqs = http.match((r) => r.url === '/api/tickets/1' || r.url === '/api/tags');
      expect(firstReqs.length).toBeGreaterThan(0);
      for (const req of firstReqs) {
        if (req.request.url === '/api/tags') req.flush(json(allTags));
        else req.flush(json(detail));
      }
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root().querySelectorAll('[data-testid="history-item"]').length).toBe(2);
      expect(root().querySelector('[data-testid="history-list"]')?.textContent ?? '').toContain('status_changed');
      expect(root().querySelector('[data-testid="tag-remove-bug"]')).toBeTruthy();

      // ---- remove the tag. The implementation may update locally and/or refresh via follow-up GETs
      // (detail, history or tag list) — either strategy is accepted, the visible outcome is what counts.
      (root().querySelector('[data-testid="tag-remove-bug"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      const del = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/tickets/1/tags/5');
      del.flush({ tags: [] });
      await fixture.whenStable();

      detail.tags = [];
      drainDetailFollowUps(http, () => detail, () => allTags);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="tag-remove-bug"]'), 'removed tag must no longer be shown').toBeNull();

      // ---- add a tag
      const addSelect = root().querySelector('[data-testid="tag-add-select"]') as HTMLSelectElement;
      expect(addSelect).toBeTruthy();
      addSelect.value = '6';
      addSelect.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();

      const addBtn = root().querySelector('[data-testid="tag-add-button"]') as HTMLButtonElement;
      expect(addBtn).toBeTruthy();
      expect(addBtn.disabled).toBe(false);
      addBtn.click();
      await fixture.whenStable();

      const add = http.expectOne((r) => r.method === 'POST' && r.url === '/api/tickets/1/tags');
      expect(add.request.body.tagId).toBe(6);
      add.flush({ tags: [{ id: 6, name: 'ui', color: '#0000ff' }] });
      await fixture.whenStable();

      detail.tags = [{ id: 6, name: 'ui', color: '#0000ff' }];
      drainDetailFollowUps(http, () => detail, () => allTags);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="tag-remove-ui"]'), 'added tag must be shown').toBeTruthy();
      expect(root().querySelector('[data-testid="tag-remove-bug"]')).toBeNull();
    });
  });
});
