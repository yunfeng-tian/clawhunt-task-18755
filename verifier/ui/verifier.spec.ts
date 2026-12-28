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
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TicketDetailComponent } from '../ticket-detail/ticket-detail';
import { TicketListComponent } from '../ticket-list/ticket-list';

function report(name: string, ok: boolean, detail = ''): void {
  // eslint-disable-next-line no-console
  console.log(`[VERIFIER] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

async function verify(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    report(name, true);
  } catch (e) {
    report(name, false, (e as Error)?.message ?? String(e));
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

function listResponse(items: unknown[], total = items.length) {
  return { items, total, page: 1, pageSize: 10 };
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

describe('verifier: existing behaviour (UI-REG)', () => {
  it('UI-REG list renders tickets and filters by status via the DOM', async () => {
    await verify('UI-REG list renders tickets and filters by status', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();

      const initial = http.match((r) => r.url === '/api/tickets' || r.url === '/api/tags');
      expect(initial.length).toBeGreaterThan(0);
      for (const req of initial) {
        if (req.request.url === '/api/tags') req.flush([]);
        else req.flush(listResponse([ticket(1, '登录超时 #1', 'open')]));
      }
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

      const initial = http.match((r) => r.url === '/api/tickets' || r.url === '/api/tags');
      for (const req of initial) {
        if (req.request.url === '/api/tags') req.flush([]);
        else req.flush(listResponse([ticket(1, 'A', 'open')]));
      }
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
  it('UI-NEW list renders tag chips and filters by tag (toggle on/off, resets page)', async () => {
    await verify('UI-NEW list renders tag chips and filters by tag', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();

      const initial = http.match((r) => r.url === '/api/tickets' || r.url === '/api/tags');
      expect(initial.length).toBeGreaterThan(0);
      for (const req of initial) {
        if (req.request.url === '/api/tags') {
          req.flush([
            { id: 1, name: 'bug', color: '#ff0000', ticketCount: 1 },
            { id: 2, name: 'ui', color: '#0000ff', ticketCount: 0 },
          ]);
        } else {
          req.flush(listResponse([ticket(1, '登录超时 #1', 'open')]));
        }
      }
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

  it('UI-NEW bulk status change + undo', async () => {
    await verify('UI-NEW list bulk status change and undo', async () => {
      const { fixture, http, root } = setupList();
      await fixture.whenStable();

      const initial = http.match((r) => r.url === '/api/tickets' || r.url === '/api/tags');
      for (const req of initial) {
        if (req.request.url === '/api/tags') req.flush([]);
        else req.flush(listResponse([ticket(1, 'A', 'open'), ticket(2, 'B', 'open')]));
      }
      await fixture.whenStable();
      fixture.detectChanges();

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
      expect(bulk.request.body).toEqual({ ids: [1, 2], status: 'done' });
      bulk.flush({ updated: [1, 2], unchanged: [], notFound: [] });
      await fixture.whenStable();

      const reload = http.expectOne((r) => r.url === '/api/tickets' && r.method === 'GET');
      reload.flush(listResponse([ticket(1, 'A', 'done'), ticket(2, 'B', 'done')]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect((root().querySelector('[data-testid="bulk-result"]') as HTMLElement).textContent).toContain('已更新 2');

      const undoBtn = root().querySelector('[data-testid="bulk-undo"]') as HTMLButtonElement;
      expect(undoBtn).toBeTruthy();
      expect(undoBtn.disabled).toBe(false);
      undoBtn.click();
      await fixture.whenStable();

      const undoReq = http.expectOne((r) => r.url === '/api/tickets/bulk-status' && r.method === 'POST');
      expect(undoReq.request.body).toEqual({ ids: [1, 2], status: 'open' });
      undoReq.flush({ updated: [1, 2], unchanged: [], notFound: [] });
      await fixture.whenStable();

      const reload2 = http.expectOne((r) => r.url === '/api/tickets' && r.method === 'GET');
      reload2.flush(listResponse([ticket(1, 'A', 'open'), ticket(2, 'B', 'open')]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect((root().querySelector('[data-testid="bulk-result"]') as HTMLElement).textContent).toContain('已撤销');
    });
  });

  it('UI-NEW detail shows tags + history and can add / remove a tag', async () => {
    await verify('UI-NEW detail shows tags and history, adds and removes a tag', async () => {
      const { fixture, http, root } = setupDetail('1');
      await fixture.whenStable();

      const detailWithTag = {
        ...ticket(1, '登录超时 #1', 'open', [{ id: 5, name: 'bug', color: '#ff0000' }]),
        comments: [],
        history: [
          { id: 2, ticketId: 1, action: 'status_changed', fromValue: 'open', toValue: 'in_progress', actor: 'alice', createdAt: '2026-01-02T00:00:00.000Z' },
          { id: 1, ticketId: 1, action: 'tag_added', fromValue: null, toValue: 'bug', actor: 'bob', createdAt: '2026-01-01T00:00:00.000Z' },
        ],
      };
      const allTags = [
        { id: 5, name: 'bug', color: '#ff0000' },
        { id: 6, name: 'ui', color: '#0000ff' },
      ];

      const firstReqs = http.match((r) => r.url === '/api/tickets/1' || r.url === '/api/tags');
      expect(firstReqs.length).toBeGreaterThan(0);
      for (const req of firstReqs) {
        if (req.request.url === '/api/tags') req.flush(allTags);
        else req.flush(detailWithTag);
      }
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root().querySelectorAll('[data-testid="history-item"]').length).toBe(2);
      expect(root().querySelector('[data-testid="history-list"]')?.textContent ?? '').toContain('status_changed');
      expect(root().querySelector('[data-testid="tag-remove-bug"]')).toBeTruthy();

      // remove the tag
      (root().querySelector('[data-testid="tag-remove-bug"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      const del = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/tickets/1/tags/5');
      del.flush({ tags: [] });
      await fixture.whenStable();
      const reloadAfterDel = http.expectOne((r) => r.method === 'GET' && r.url === '/api/tickets/1');
      reloadAfterDel.flush({ ...detailWithTag, tags: [] });
      await fixture.whenStable();
      fixture.detectChanges();

      // add a tag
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
      expect(add.request.body).toEqual({ tagId: 6 });
      add.flush({ tags: [{ id: 6, name: 'ui', color: '#0000ff' }] });
      await fixture.whenStable();
      const reloadAfterAdd = http.expectOne((r) => r.method === 'GET' && r.url === '/api/tickets/1');
      reloadAfterAdd.flush({ ...detailWithTag, tags: [{ id: 6, name: 'ui', color: '#0000ff' }] });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root().querySelector('[data-testid="tag-remove-ui"]')).toBeTruthy();
    });
  });
});
