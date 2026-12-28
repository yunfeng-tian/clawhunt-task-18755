import type { TicketPriority, TicketStatus } from '../db/schema.js';

export interface TicketDto {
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

export interface CommentDto {
  id: number;
  ticketId: number;
  author: string;
  body: string;
  createdAt: string;
}

export interface TicketDetailDto extends TicketDto {
  comments: CommentDto[];
}

export interface TicketListResponse {
  items: TicketDto[];
  total: number;
  page: number;
  pageSize: number;
}
