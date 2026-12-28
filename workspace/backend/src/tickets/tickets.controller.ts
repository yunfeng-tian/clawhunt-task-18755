import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ASSIGNEES } from '../db/schema.js';
import { TicketsService } from './tickets.service.js';
import type { CommentDto, TicketDetailDto, TicketDto, TicketListResponse } from './tickets.types.js';

@Controller()
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('assignees')
  getAssignees(): readonly string[] {
    return ASSIGNEES;
  }

  @Get('tickets')
  list(@Query() query: Record<string, string>): TicketListResponse {
    return this.tickets.list(query ?? {});
  }

  @Post('tickets')
  @HttpCode(201)
  create(@Body() body: Record<string, unknown>): TicketDetailDto {
    return this.tickets.create(body ?? {});
  }

  @Get('tickets/:id')
  getOne(@Param('id', ParseIntPipe) id: number): TicketDetailDto {
    return this.tickets.findOne(id);
  }

  @Patch('tickets/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>): TicketDetailDto {
    return this.tickets.update(id, body ?? {});
  }

  @Delete('tickets/:id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number): void {
    this.tickets.remove(id);
  }

  @Get('tickets/:id/comments')
  listComments(@Param('id', ParseIntPipe) id: number): CommentDto[] {
    return this.tickets.listComments(id);
  }

  @Post('tickets/:id/comments')
  @HttpCode(201)
  addComment(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>): CommentDto {
    return this.tickets.addComment(id, body ?? {});
  }
}

export type { TicketDto };
