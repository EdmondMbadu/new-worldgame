import { Routes } from '@angular/router';
import { AuthGuard } from '../../services/auth.guard';
import { SolutionDetailsComponent } from './solution-details.component';

export const solutionDetailsRoutes: Routes = [
  { path: '', component: SolutionDetailsComponent, canActivate: [AuthGuard] },
];
