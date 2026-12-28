import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TicketApiService } from '../api.service';
import { STATUSES, STATUS_LABELS, type TicketDetail, type TicketStatus } from '../models';

@Component({
  selector: 'app-ticket-detail',
  imports: [RouterLink],
  template: `
    <p><a routerLink="/tickets">← 返回列表</a></p>

    @if (loadError()) {
      <p class="error">{{ loadError() }}</p>
    }

    @if (ticket(); as t) {
      <h2>{{ t.title }}</h2>
      <dl class="meta">
        <dt>状态</dt>
        <dd>
          <select aria-label="修改状态" [value]="t.status" (change)="changeStatus($any($event.target).value)">
            @for (s of statuses; track s) {
              <option [value]="s">{{ label(s) }}</option>
            }
          </select>
        </dd>
        <dt>优先级</dt>
        <dd>{{ t.priority }}</dd>
        <dt>经办人</dt>
        <dd>{{ t.assignee ?? '未指派' }}</dd>
        <dt>更新时间</dt>
        <dd>{{ t.updatedAt }}</dd>
      </dl>

      <p class="description">{{ t.description }}</p>

      <h3>评论（{{ t.comments.length }}）</h3>
      <ul class="comments">
        @for (c of t.comments; track c.id) {
          <li>
            <strong>{{ c.author }}</strong> <small>{{ c.createdAt }}</small>
            <p>{{ c.body }}</p>
          </li>
        }
        @if (t.comments.length === 0) {
          <li class="empty">还没有评论</li>
        }
      </ul>

      <form class="comment-form" (submit)="$event.preventDefault(); submitComment()">
        <input
          type="text"
          placeholder="作者"
          aria-label="评论作者"
          [value]="author()"
          (input)="author.set($any($event.target).value)"
        />
        <input
          type="text"
          placeholder="评论内容"
          aria-label="评论内容"
          [value]="body()"
          (input)="body.set($any($event.target).value)"
        />
        <button type="submit" [disabled]="!author().trim() || !body().trim()">添加评论</button>
      </form>
    }
  `,
})
export class TicketDetailComponent {
  private readonly api = inject(TicketApiService);
  private readonly route = inject(ActivatedRoute);

  readonly statuses = STATUSES;
  readonly ticket = signal<TicketDetail | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly author = signal('');
  readonly body = signal('');

  readonly ticketId = Number(this.route.snapshot.paramMap.get('id'));

  constructor() {
    this.load();
  }

  label(status: TicketStatus): string {
    return STATUS_LABELS[status];
  }

  load(): void {
    this.api.getTicket(this.ticketId).subscribe({
      next: (t) => this.ticket.set(t),
      error: () => this.loadError.set('工单不存在或加载失败'),
    });
  }

  changeStatus(status: TicketStatus): void {
    this.api.updateTicket(this.ticketId, { status }).subscribe({
      next: (t) => this.ticket.set(t),
    });
  }

  submitComment(): void {
    const author = this.author().trim();
    const body = this.body().trim();
    if (!author || !body) return;
    this.api.addComment(this.ticketId, { author, body }).subscribe({
      next: () => {
        this.author.set('');
        this.body.set('');
        this.load();
      },
    });
  }
}
