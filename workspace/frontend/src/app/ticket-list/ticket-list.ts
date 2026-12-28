import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TicketApiService } from '../api.service';
import { STATUSES, STATUS_LABELS, type Ticket, type TicketStatus } from '../models';

@Component({
  selector: 'app-ticket-list',
  imports: [RouterLink],
  template: `
    <section class="toolbar">
      <input
        type="search"
        placeholder="搜索工单..."
        aria-label="搜索工单"
        [value]="q()"
        (input)="onSearchInput($any($event.target).value)"
      />
      <select aria-label="按状态筛选" [value]="status()" (change)="onStatusChange($any($event.target).value)">
        <option value="">全部状态</option>
        @for (s of statuses; track s) {
          <option [value]="s">{{ label(s) }}</option>
        }
      </select>
    </section>

    <p class="summary">共 {{ total() }} 条 · 第 {{ page() }} / {{ totalPages() }} 页</p>

    <table class="ticket-table">
      <thead>
        <tr>
          <th>#</th>
          <th>标题</th>
          <th>状态</th>
          <th>优先级</th>
          <th>经办人</th>
          <th>评论</th>
        </tr>
      </thead>
      <tbody>
        @for (t of tickets(); track t.id) {
          <tr>
            <td>{{ t.id }}</td>
            <td><a [routerLink]="['/tickets', t.id]">{{ t.title }}</a></td>
            <td>{{ label(t.status) }}</td>
            <td>{{ t.priority }}</td>
            <td>{{ t.assignee ?? '未指派' }}</td>
            <td>{{ t.commentCount }}</td>
          </tr>
        }
        @if (tickets().length === 0) {
          <tr>
            <td colspan="6" class="empty">没有匹配的工单</td>
          </tr>
        }
      </tbody>
    </table>

    <nav class="pager">
      <button type="button" (click)="prevPage()" [disabled]="page() <= 1">上一页</button>
      <button type="button" (click)="nextPage()" [disabled]="page() >= totalPages()">下一页</button>
    </nav>
  `,
})
export class TicketListComponent {
  private readonly api = inject(TicketApiService);

  readonly statuses = STATUSES;
  readonly tickets = signal<Ticket[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly q = signal('');
  readonly status = signal('');
  readonly loading = signal(false);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));

  constructor() {
    this.load();
  }

  label(status: TicketStatus): string {
    return STATUS_LABELS[status];
  }

  load(): void {
    this.loading.set(true);
    this.api
      .listTickets({ q: this.q().trim(), status: this.status(), page: this.page(), pageSize: this.pageSize() })
      .subscribe({
        next: (res) => {
          this.tickets.set(res.items);
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  onSearchInput(value: string): void {
    this.q.set(value);
    this.page.set(1);
    this.load();
  }

  onStatusChange(value: string): void {
    this.status.set(value);
    this.page.set(1);
    this.load();
  }

  prevPage(): void {
    if (this.page() > 1) {
      this.page.update((p) => p - 1);
      this.load();
    }
  }

  nextPage(): void {
    if (this.page() < this.totalPages()) {
      this.page.update((p) => p + 1);
      this.load();
    }
  }
}
