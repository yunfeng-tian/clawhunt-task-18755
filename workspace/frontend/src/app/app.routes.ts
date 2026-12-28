import { Routes } from '@angular/router';
import { TicketDetailComponent } from './ticket-detail/ticket-detail';
import { TicketListComponent } from './ticket-list/ticket-list';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tickets' },
  { path: 'tickets', component: TicketListComponent },
  { path: 'tickets/:id', component: TicketDetailComponent },
  { path: '**', redirectTo: 'tickets' },
];
