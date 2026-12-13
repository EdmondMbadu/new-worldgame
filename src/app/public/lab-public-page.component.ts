import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../services/auth.service';
import { SharedModule } from '../shared/shared.module';

@Component({
  selector: 'app-lab-public-page',
  imports: [SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let member = user();
    <app-navbar
      [sideBarSmall]="true"
      [sideBarBig]="false"
      [showMoreOrLess]="false"
      [email]="member?.email || ''"
      [firstName]="member?.firstName || ''"
      [lastName]="member?.lastName || ''"
      [path]="member?.email ? 'home' : ''"
      current=""
    />
    <main class="lab-workspace" [class.guest]="!member?.email"><ng-content /></main>
    <app-footer />
  `,
  styles: `
    .guest {
      padding-left: 0;
    }
    .lab-workspace {
      padding-top: 78px;
      min-height: calc(100svh - 100px);
    }
    @media (min-width: 640px) {
      main:not(.guest) + app-footer {
        display: block;
        margin-left: 64px;
      }
    }
    @media (max-width: 639px) {
      .lab-workspace {
        padding-top: 71px;
      }
    }
  `,
})
export class LabPublicPageComponent {
  readonly user = toSignal(inject(AuthService).user$);
}
