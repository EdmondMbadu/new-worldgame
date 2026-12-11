import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { HomeChallengeComponent } from '../components/home-challenge/home-challenge.component';
import { ToastComponent } from '../components/toast/toast.component';
import { AuthGuard } from '../services/auth.guard';
import { NavbarModule } from '../shared/navbar.module';
import { ChallengeCardModule } from './challenge-card.module';
import { DropZoneModule } from './drop-zone.module';

@NgModule({
  declarations: [HomeChallengeComponent],
  imports: [
    CommonModule, FormsModule, TranslateModule, NavbarModule, ToastComponent,
    ChallengeCardModule, DropZoneModule,
    RouterModule.forChild([{ path: ':id', component: HomeChallengeComponent, canActivate: [AuthGuard] }]),
  ],
})
export class HomeChallengePageModule {}
