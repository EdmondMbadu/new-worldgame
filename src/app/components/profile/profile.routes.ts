import { Routes } from '@angular/router';
import { AuthGuard } from '../../services/auth.guard';
import { ProfileComponent } from './profile.component';

export const profileRoutes: Routes = [
  { path: '', component: ProfileComponent, canActivate: [AuthGuard] },
];
