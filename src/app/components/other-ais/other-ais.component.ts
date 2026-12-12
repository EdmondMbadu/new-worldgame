import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../services/auth.service';
import { AvatarRegistryService } from '../../services/avatar-registry.service';

@Component({
  selector: 'app-other-ais',
  templateUrl: './other-ais.component.html',
  styleUrl: './other-ais.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class OtherAisComponent {
  readonly user = toSignal(inject(AuthService).user$);
  private readonly registry = inject(AvatarRegistryService);
  private readonly labels = toSignal(
    inject(TranslateService).stream(['otherAis.avatars', 'landingHome.sdgs.items']),
  );
  readonly groups = ['all', 'colleague', 'elder'] as const;
  readonly numbers = Array.from({ length: 17 }, (_, i) => i + 1);
  readonly group = signal<(typeof this.groups)[number]>('all');
  readonly goal = signal(0);
  readonly search = signal('');

  readonly guides = computed(() => {
    const user = this.user();
    const admin = String(user?.admin).toLowerCase() === 'true' || user?.role === 'admin';
    const labels = this.labels();
    return this.registry
      .getAll()
      .filter((a) => !a.requiresAdmin || admin)
      .map((a) => {
        const bio = labels?.['otherAis.avatars']?.[a.guideKey];
        const topics = a.sdgs?.map((n) => labels?.['landingHome.sdgs.items']?.[n]?.name);
        return {
          ...a,
          portrait: ['arjun', 'sofia', 'tane', 'zara'].includes(a.guideKey)
            ? '/assets/img/' + a.guideKey + '-agent-thumb.png'
            : a.avatarPath,
          index: [a.name, bio?.intro, bio?.focus, bio?.question, ...(topics || [])].join(' ').toLowerCase(),
        };
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  });

  readonly matches = computed(() => {
    const text = this.search().trim().toLowerCase();
    const number = /^(?:sdg|odd)?\s*(\d+)$/.exec(text);
    const goal = this.goal();
    return this.guides().filter(
      (a) =>
        (!goal || a.sdgs?.includes(goal)) &&
        (number ? a.sdgs?.includes(Number(number[1])) : a.index.includes(text)),
    );
  });
  readonly counts = computed(() => {
    const all = this.matches().length;
    const elder = this.matches().filter((a) => a.group === 'elder').length;
    return { all, elder, colleague: all - elder };
  });
  readonly visible = computed(() =>
    this.matches().filter((a) => this.group() === 'all' || a.group === this.group()),
  );

  clear() {
    this.search.set('');
    this.goal.set(0);
    this.group.set('all');
  }
}
