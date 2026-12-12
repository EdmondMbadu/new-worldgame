import { Routes } from '@angular/router';
import { AuthGuard } from '../../services/auth.guard';
import { CreateSolutionComponent } from './create-solution.component';

export const createSolutionRoutes: Routes = [
  { path: '', component: CreateSolutionComponent, canActivate: [AuthGuard] },
];
