import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FullDiscussionComponent } from '../components/full-discussion/full-discussion.component';
import { AuthGuard } from '../services/auth.guard';
import { NavbarModule } from '../shared/navbar.module';

@NgModule({
  declarations: [FullDiscussionComponent],
  imports: [
    CommonModule, FormsModule, NavbarModule,
    RouterModule.forChild([
      { path: 'full-discussion/:id', component: FullDiscussionComponent, canActivate: [AuthGuard] },
      { path: 'challenge-discussion/:id', component: FullDiscussionComponent, canActivate: [AuthGuard],
        data: { docPrefix: 'challengePages' } },
    ]),
  ],
})
export class DiscussionPageModule {}
