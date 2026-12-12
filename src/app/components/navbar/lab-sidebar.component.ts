import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { GSL_2027_DATES } from 'src/app/utils/gsl-workshop-dates';

@Component({
  selector: 'app-lab-sidebar',
  standalone: true,
  imports: [RouterModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lab-sidebar.component.html',
  styleUrl: './lab-sidebar.component.css',
})
export class LabSidebarComponent {
  @Input() compact = false;
  @Input() drawer = false;
  @Input() sidebarOnly = false;
  @Input() expandedLinks = true;
  @Input() schoolLabel = '';
  @Input() schoolQuery = {};
  @Input() showWorkshop = false;
  @Input() showBeta = false;
  @Input() section = '';
  @Output() toggleRail = new EventEmitter<void>();
  @Output() toggleLinks = new EventEmitter<void>();
  @Output() navigate = new EventEmitter<void>();
  @Output() dismissWorkshop = new EventEmitter<void>();
  @Output() dismissBeta = new EventEmitter<void>();

  readonly dates = GSL_2027_DATES;
  readonly icons = '/assets/img/lab-navigation.svg#';
  readonly primary = [
    { path: '/home', icon: 'home', label: 'home' },
    { path: '/problem-list-view', icon: 'workspace', label: 'myWorkspace' },
    { path: '/create-solution', icon: 'start', label: 'startCustomChallenge' },
    { path: '/challenge-spaces', icon: 'spaces', label: 'myChallengeSpaces' },
    { path: '/solutions', icon: 'library', label: 'solutionsLibrary' },
    { path: '/operating-manual', icon: 'book', label: 'operatingManual' },
  ];
  readonly explore = [
    { path: '/problem-list-feedback', icon: 'evaluation', label: 'evaluations' },
    { path: '/broadcasts', icon: 'join', label: 'joinSolution' },
    { path: '/join-tournament', icon: 'trophy', label: 'tournament' },
    { path: '/discover', icon: 'globe', label: 'generalAssembly' },
    { path: '/blogs/nwg-solution-tour', icon: 'tour', label: 'solutionTour' },
    { path: '/other-ais', icon: 'ai', label: 'otherAis' },
  ];
}
