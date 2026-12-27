import { Routes } from '@angular/router';
import { AuthGuard } from '../../services/auth.guard';
import { WhiteboardComponent } from './whiteboard.component';

export const whiteboardRoutes: Routes = [
  { path: '', component: WhiteboardComponent, canActivate: [AuthGuard] },
];
