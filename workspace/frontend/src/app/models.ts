export type TicketStatus = 'open' | 'in_progress' | 'done';
export type TicketPriority = 'low' | 'medium' | 'high';

export const STATUSES: TicketStatus[] = ['open', 'in_progress', 'done'];
export const PRIORITIES: TicketPriority[] = ['low', 'medium', 'high'];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: '待处理',
  in_progress: '处理中',
  done: '已完成',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

export interface Ticket {
  id: number;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignee: string | null;
  createdAt: string;
  updatedAt: string;
  commentCount: number;
}

export interface Comment {
  id: number;
  ticketId: number;
  author: string;
  body: string;
  createdAt: string;
}

export interface TicketDetail extends Ticket {
  comments: Comment[];
}

export interface TicketListResponse {
  items: Ticket[];
  total: number;
  page: number;
  pageSize: number;
}
