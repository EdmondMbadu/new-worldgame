import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-profile-achievements',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ 'profile.achievements.title' | translate }}</h2>
    @for (badge of ['solutionCompleted', 'points']; track badge) {
      @if (badge !== 'points' || hasPoints) {
        <details>
          <summary #trigger>
            <span class="medal" [class.gold]="badge === 'points'">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                @if (badge === 'points') {
                  <path d="M7 3h10v5q0 7-5 7t-5-7ZM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-4 1h8"/>
                } @else {
                  <circle cx="12" cy="9" r="7"/><path d="m9 9 2 2 4-4M7 14l-2 8 7-3 7 3-2-8"/>
                }
              </svg>
            </span>
            {{ 'profile.achievements.' + badge + '.title' | translate }}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </summary>
          @defer (on interaction(trigger)) {
            <img class="badge" width="100" height="100" loading="lazy" [src]="badge === 'points' ? '/assets/img/nwg-solution-badge.png' : '/assets/img/solution-completed-badge.png'" alt="">
          }
          <p>{{ 'profile.achievements.' + badge + '.description' | translate }}</p>
        </details>
      }
    }
  `,
  styles: `
    :host { display: block; }
    h2 { font: 400 32px/1.08 var(--lab-serif); letter-spacing: -.015em; margin-bottom: 12px; }
    summary { display: flex; gap: 12px; align-items: center; padding-block: 9px; cursor: pointer; font-size: 15px; font-weight: 500; }
    summary::-webkit-details-marker { display: none; }
    summary svg { color: var(--lab-teal); margin-left: auto; }
    details[open] summary > svg { transform: rotate(180deg); }
    details p { color: var(--lab-copy); margin: 0 0 8px; font-size: 14px; }
    .medal { display: grid; place-items: center; width: 42px; height: 42px; background: var(--lab-tint); border-radius: 50%; flex: none; }
    .medal svg { width: 23px; height: 23px; margin: 0; }
    .medal.gold { background: #fff1cd; }
    .gold svg { color: #976111; }
    .badge { margin: 6px auto 14px; }
  `,
})
export class ProfileAchievementsComponent {
  @Input() hasPoints = false;
}
