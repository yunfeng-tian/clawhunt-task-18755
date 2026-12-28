import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseService } from '../db/database.service.js';
import { TicketsService } from './tickets.service.js';

describe('TicketsService (existing behaviour)', () => {
  let database: DatabaseService;
  let service: TicketsService;

  beforeEach(() => {
    process.env['DB_PATH'] = ':memory:';
    database = new DatabaseService();
    service = new TicketsService(database);
  });

  it('seeds 60 tickets with a deterministic total', () => {
    const page = service.list({});
    expect(page.total).toBe(60);
    expect(page.items).toHaveLength(10);
    expect(page.page).toBe(1);
  });

  it('filters by status and by q, and paginates', () => {
    const open = service.list({ status: 'open', pageSize: '50' });
    expect(open.total).toBe(20);
    expect(open.items.every((t) => t.status === 'open')).toBe(true);

    const search = service.list({ q: '登录超时', pageSize: '50' });
    expect(search.total).toBeGreaterThan(0);
    expect(search.items.every((t) => t.title.includes('登录超时') || t.description.includes('登录超时'))).toBe(true);

    const page2 = service.list({ page: '2', pageSize: '10' });
    expect(page2.items).toHaveLength(10);
  });

  it('creates, updates, comments and deletes a ticket', () => {
    const created = service.create({ title: '新工单', description: '描述' });
    expect(created.id).toBeGreaterThan(60);
    expect(created.status).toBe('open');
    expect(created.priority).toBe('medium');
    expect(created.assignee).toBeNull();

    const updated = service.update(created.id, { status: 'in_progress', assignee: 'alice' });
    expect(updated.status).toBe('in_progress');
    expect(updated.assignee).toBe('alice');

    const comment = service.addComment(created.id, { author: 'bob', body: '收到' });
    expect(comment.ticketId).toBe(created.id);
    expect(service.findOne(created.id).comments).toHaveLength(1);

    service.remove(created.id);
    expect(() => service.findOne(created.id)).toThrowError(/not found/);
  });
});
