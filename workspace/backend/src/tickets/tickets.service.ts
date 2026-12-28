import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service.js';
import { ASSIGNEES, PRIORITIES, STATUSES } from '../db/schema.js';
import type { TicketPriority, TicketStatus } from '../db/schema.js';
import type { CommentDto, TicketDetailDto, TicketDto, TicketListResponse } from './tickets.types.js';

export interface ListQuery {
  q?: string;
  status?: string;
  page?: string;
  pageSize?: string;
}

interface TicketRow {
  id: number;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignee: string | null;
  created_at: string;
  updated_at: string;
  comment_count?: number;
}

interface CommentRow {
  id: number;
  ticket_id: number;
  author: string;
  body: string;
  created_at: string;
}

function toTicketDto(row: TicketRow): TicketDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assignee: row.assignee,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    commentCount: row.comment_count ?? 0,
  };
}

function toCommentDto(row: CommentRow): CommentDto {
  return { id: row.id, ticketId: row.ticket_id, author: row.author, body: row.body, createdAt: row.created_at };
}

function parsePositiveInt(raw: string | undefined, fallback: number, field: string): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(`${field} must be a positive integer`);
  }
  return n;
}

@Injectable()
export class TicketsService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  list(query: ListQuery): TicketListResponse {
    const page = parsePositiveInt(query.page, 1, 'page');
    const pageSize = parsePositiveInt(query.pageSize, 10, 'pageSize');
    if (pageSize > 50) {
      throw new BadRequestException('pageSize must be <= 50');
    }

    const status = (query.status ?? '').trim();
    if (status !== '' && !(STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestException(`status must be one of: ${STATUSES.join(', ')}`);
    }
    const q = (query.q ?? '').trim();

    const where: string[] = [];
    const params: unknown[] = [];
    if (status !== '') {
      where.push('t.status = ?');
      params.push(status);
    }
    if (q !== '') {
      where.push('(t.title LIKE ? OR t.description LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM tickets t ${whereSql}`)
      .get(...(params as never[])) as { n: number };

    const rows = this.db
      .prepare(
        `SELECT t.*, (SELECT COUNT(*) FROM comments c WHERE c.ticket_id = t.id) AS comment_count
           FROM tickets t ${whereSql}
          ORDER BY t.created_at DESC, t.id DESC
          LIMIT ? OFFSET ?`,
      )
      .all(...(params as never[]), pageSize, (page - 1) * pageSize) as unknown as TicketRow[];

    return { items: rows.map(toTicketDto), total: totalRow.n, page, pageSize };
  }

  findOne(id: number): TicketDetailDto {
    const row = this.db
      .prepare(
        `SELECT t.*, (SELECT COUNT(*) FROM comments c WHERE c.ticket_id = t.id) AS comment_count
           FROM tickets t WHERE t.id = ?`,
      )
      .get(id) as TicketRow | undefined;
    if (!row) {
      throw new NotFoundException(`ticket ${id} not found`);
    }
    const comments = this.db
      .prepare('SELECT * FROM comments WHERE ticket_id = ? ORDER BY created_at ASC, id ASC')
      .all(id) as unknown as CommentRow[];
    return { ...toTicketDto(row), comments: comments.map(toCommentDto) };
  }

  create(body: Record<string, unknown>): TicketDetailDto {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('request body must be a JSON object');
    }
    const title = this.validateTitle(body['title']);
    const description = this.validateDescription(body['description']);
    const status = body['status'] === undefined ? 'open' : this.validateStatus(body['status']);
    const priority = body['priority'] === undefined ? 'medium' : this.validatePriority(body['priority']);
    const assignee = body['assignee'] === undefined ? null : this.validateAssignee(body['assignee']);
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        'INSERT INTO tickets (title, description, status, priority, assignee, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(title, description, status, priority, assignee, now, now);
    return this.findOne(Number(res.lastInsertRowid));
  }

  update(id: number, body: Record<string, unknown>): TicketDetailDto {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('request body must be a JSON object');
    }
    const existing = this.db.prepare('SELECT id FROM tickets WHERE id = ?').get(id) as { id: number } | undefined;
    if (!existing) {
      throw new NotFoundException(`ticket ${id} not found`);
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    if ('title' in body) {
      sets.push('title = ?');
      params.push(this.validateTitle(body['title']));
    }
    if ('description' in body) {
      sets.push('description = ?');
      params.push(this.validateDescription(body['description']));
    }
    if ('status' in body) {
      sets.push('status = ?');
      params.push(this.validateStatus(body['status']));
    }
    if ('priority' in body) {
      sets.push('priority = ?');
      params.push(this.validatePriority(body['priority']));
    }
    if ('assignee' in body) {
      sets.push('assignee = ?');
      params.push(this.validateAssignee(body['assignee']));
    }
    if (sets.length === 0) {
      return this.findOne(id);
    }
    sets.push('updated_at = ?');
    params.push(new Date().toISOString());
    this.db.prepare(`UPDATE tickets SET ${sets.join(', ')} WHERE id = ?`).run(...(params as never[]), id);
    return this.findOne(id);
  }

  remove(id: number): void {
    const res = this.db.prepare('DELETE FROM tickets WHERE id = ?').run(id);
    if (res.changes === 0) {
      throw new NotFoundException(`ticket ${id} not found`);
    }
  }

  listComments(ticketId: number): CommentDto[] {
    this.requireTicket(ticketId);
    const rows = this.db
      .prepare('SELECT * FROM comments WHERE ticket_id = ? ORDER BY created_at ASC, id ASC')
      .all(ticketId) as unknown as CommentRow[];
    return rows.map(toCommentDto);
  }

  addComment(ticketId: number, body: Record<string, unknown>): CommentDto {
    this.requireTicket(ticketId);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('request body must be a JSON object');
    }
    const author = body['author'];
    const text = body['body'];
    if (typeof author !== 'string' || author.trim() === '') {
      throw new BadRequestException('author is required and must be a non-empty string');
    }
    if (typeof text !== 'string' || text.trim() === '') {
      throw new BadRequestException('body is required and must be a non-empty string');
    }
    if (author.trim().length > 60) {
      throw new BadRequestException('author must be at most 60 characters');
    }
    if (text.trim().length > 2000) {
      throw new BadRequestException('body must be at most 2000 characters');
    }
    const now = new Date().toISOString();
    const res = this.db
      .prepare('INSERT INTO comments (ticket_id, author, body, created_at) VALUES (?, ?, ?, ?)')
      .run(ticketId, author.trim(), text.trim(), now);
    const row = this.db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(res.lastInsertRowid)) as CommentRow;
    return toCommentDto(row);
  }

  private requireTicket(id: number): void {
    const row = this.db.prepare('SELECT id FROM tickets WHERE id = ?').get(id) as { id: number } | undefined;
    if (!row) {
      throw new NotFoundException(`ticket ${id} not found`);
    }
  }

  private validateTitle(raw: unknown): string {
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new BadRequestException('title is required and must be a non-empty string');
    }
    const title = raw.trim();
    if (title.length > 200) {
      throw new BadRequestException('title must be at most 200 characters');
    }
    return title;
  }

  private validateDescription(raw: unknown): string {
    if (raw === undefined || raw === null) return '';
    if (typeof raw !== 'string') {
      throw new BadRequestException('description must be a string');
    }
    if (raw.length > 5000) {
      throw new BadRequestException('description must be at most 5000 characters');
    }
    return raw;
  }

  private validateStatus(raw: unknown): TicketStatus {
    if (typeof raw !== 'string' || !(STATUSES as readonly string[]).includes(raw)) {
      throw new BadRequestException(`status must be one of: ${STATUSES.join(', ')}`);
    }
    return raw as TicketStatus;
  }

  private validatePriority(raw: unknown): TicketPriority {
    if (typeof raw !== 'string' || !(PRIORITIES as readonly string[]).includes(raw)) {
      throw new BadRequestException(`priority must be one of: ${PRIORITIES.join(', ')}`);
    }
    return raw as TicketPriority;
  }

  private validateAssignee(raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'string' && (ASSIGNEES as readonly string[]).includes(raw)) return raw;
    throw new BadRequestException(`assignee must be one of: ${ASSIGNEES.join(', ')} or null`);
  }
}
