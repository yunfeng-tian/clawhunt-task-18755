import type Database from 'better-sqlite3';

export const STATUSES = ['open', 'in_progress', 'done'] as const;
export type TicketStatus = (typeof STATUSES)[number];

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type TicketPriority = (typeof PRIORITIES)[number];

export const ASSIGNEES = ['alice', 'bob', 'carol', 'dave'] as const;

/**
 * Schema of the existing (initial) application: tickets + comments.
 * The new features (tags, ticket history) are NOT part of this schema yet:
 * adding them is part of the task.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('open', 'in_progress', 'done')),
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  assignee TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_ticket ON comments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
`;

const SUBJECTS = [
  '登录超时',
  '报表导出失败',
  '搜索结果为空',
  '导出 CSV 乱码',
  '通知邮件重复发送',
  '权限校验异常',
  '附件上传失败',
  '页面白屏',
];

/**
 * Deterministic seed data: 60 tickets, 3 statuses, 4 assignees, fixed timestamps.
 * Only used when the tickets table is empty, so restarts keep existing data.
 */
export function seedIfEmpty(db: Database.Database): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number };
  if (count.n > 0) return;

  const insertTicket = db.prepare(
    'INSERT INTO tickets (title, description, status, priority, assignee, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const insertComment = db.prepare(
    'INSERT INTO comments (ticket_id, author, body, created_at) VALUES (?, ?, ?, ?)',
  );

  const base = Date.parse('2026-01-01T00:00:00.000Z');
  const tx = db.transaction(() => {
    for (let i = 1; i <= 60; i++) {
      const subject = SUBJECTS[(i - 1) % SUBJECTS.length];
      const title = `${subject} #${i}`;
      const description = `${title}：用户反馈${subject}，复现步骤与截图见工单记录（种子数据 #${i}）。`;
      const status = STATUSES[(i - 1) % STATUSES.length];
      const priority = PRIORITIES[(i * 2) % PRIORITIES.length];
      const assignee = i % 5 === 0 ? null : ASSIGNEES[(i - 1) % ASSIGNEES.length];
      const createdAt = new Date(base + i * 3_600_000).toISOString();
      const updatedAt = new Date(base + i * 3_600_000 + 1_800_000).toISOString();
      const res = insertTicket.run(title, description, status, priority, assignee, createdAt, updatedAt);
      const ticketId = Number(res.lastInsertRowid);
      if (i % 4 === 0) {
        insertComment.run(ticketId, ASSIGNEES[i % ASSIGNEES.length], `已收到，正在排查（#${i}）。`, new Date(base + i * 3_600_000 + 600_000).toISOString());
        insertComment.run(ticketId, ASSIGNEES[(i + 1) % ASSIGNEES.length], `补充日志已上传（#${i}）。`, new Date(base + i * 3_600_000 + 1_200_000).toISOString());
      }
    }
  });
  tx();
}
