import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { Comment, TicketDetail, TicketListResponse, TicketPriority, TicketStatus } from './models';

export const API_BASE = '/api';

export interface TicketListParams {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface TicketPatch {
  title?: string;
  description?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assignee?: string | null;
}

@Injectable({ providedIn: 'root' })
export class TicketApiService {
  private readonly http = inject(HttpClient);

  listTickets(params: TicketListParams = {}): Observable<TicketListResponse> {
    let httpParams = new HttpParams();
    if (params.q) httpParams = httpParams.set('q', params.q);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.page !== undefined) httpParams = httpParams.set('page', String(params.page));
    if (params.pageSize !== undefined) httpParams = httpParams.set('pageSize', String(params.pageSize));
    return this.http.get<TicketListResponse>(`${API_BASE}/tickets`, { params: httpParams });
  }

  getTicket(id: number): Observable<TicketDetail> {
    return this.http.get<TicketDetail>(`${API_BASE}/tickets/${id}`);
  }

  updateTicket(id: number, patch: TicketPatch): Observable<TicketDetail> {
    return this.http.patch<TicketDetail>(`${API_BASE}/tickets/${id}`, patch);
  }

  addComment(ticketId: number, comment: { author: string; body: string }): Observable<Comment> {
    return this.http.post<Comment>(`${API_BASE}/tickets/${ticketId}/comments`, comment);
  }

  listAssignees(): Observable<string[]> {
    return this.http.get<string[]>(`${API_BASE}/assignees`);
  }
}
