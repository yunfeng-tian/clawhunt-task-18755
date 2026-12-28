import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module.js';
import { TicketsModule } from './tickets/tickets.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [DbModule, TicketsModule],
  controllers: [HealthController],
})
export class AppModule {}
