import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { CKEditorModule } from '@ckeditor/ckeditor5-angular';
import { TranslateModule } from '@ngx-translate/core';
import { PlaygroundChatComponent } from '../components/playground-step/playground-chat.component';
import { StrategyUpdatesComponent } from '../components/playground-step/strategy-updates.component';
import { PlaygroundStepComponent } from '../components/playground-step/playground-step.component';
import { PlaygroundStepsComponent } from '../components/playground-steps/playground-steps.component';
import { DeckFilesComponent } from '../components/playground-steps/deck-files.component';
import { AuthGuard } from '../services/auth.guard';
import { NavbarModule } from '../shared/navbar.module';
import { SolutionAlignmentPipe } from '../utils/solution-text-alignment';

@NgModule({
  declarations: [PlaygroundStepsComponent, PlaygroundStepComponent],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    CKEditorModule,
    SolutionAlignmentPipe,
    TranslateModule,
    PlaygroundChatComponent,
    DeckFilesComponent,
    StrategyUpdatesComponent,
    NavbarModule,
    RouterModule.forChild([{
      path: '',
      component: PlaygroundStepsComponent,
      canActivate: [AuthGuard],
      canDeactivate: [(page: PlaygroundStepsComponent) => page.canLeave()],
      data: { requireParticipant: true },
    }]),
  ],
})
export class PlaygroundStepsPageModule {}
