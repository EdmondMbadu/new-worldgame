import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, Subject, switchMap, timeout } from 'rxjs';
import { invitationCover } from '../../utils/invitation-cover';
import { Broadcast, Solution } from '../../models/solution';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';

type Status = 'all' | 'active' | 'paused';
type Sort = 'newest' | 'oldest' | 'title';

function plainText(value?: string) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function invitation(broadcast: Broadcast, solution?: Solution) {
  const profile = solution?.recruitmentProfile;
  const title = plainText(broadcast.title) || plainText(solution?.title);
  const author = solution?.ownerName || solution?.authorName || broadcast.createdByName;
  const message =
    plainText(solution?.broadCastInviteMessage) ||
    plainText(broadcast.message) ||
    plainText(profile?.challengeDescription) ||
    plainText(profile?.scopeOfWork) ||
    (broadcast.includeReadMe && plainText(broadcast.readMe)) ||
    plainText(solution?.description);
  const cover = {
    title,
    solutionId: broadcast.solutionId,
    category: solution?.category,
    solutionArea: solution?.solutionArea,
  };
  const goals = solution?.sdgs || [];

  return {
    id: broadcast.broadcastId,
    solutionId: broadcast.solutionId,
    title,
    author,
    message,
    status: broadcast.status,
    ...invitationCover({ ...cover, image: solution?.image }),
    designers: Object.keys(solution?.participants || {}).length,
    goals: goals.length,
    commitment: profile?.timeCommitment?.trim(),
    search: [
      title,
      author,
      solution?.authorName,
      message,
      profile?.focusArea,
      profile?.skills,
      profile?.teamLabel,
      profile?.interests,
      solution?.solutionArea,
      ...goals,
    ]
      .join(' ')
      .toLowerCase(),
  };
}

@Component({
  selector: 'app-broadcasted-solutions',
  templateUrl: './broadcasted-solutions.component.html',
  styleUrl: './broadcasted-solutions.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class BroadcastedSolutionsComponent {
  readonly user$ = inject(AuthService).user$;
  private readonly service = inject(SolutionService);
  readonly retry = new Subject<void>();
  readonly query = signal('');
  readonly status = signal<Status>('all');
  readonly sort = signal<Sort>('newest');
  readonly filters = ['all', 'active', 'paused'] as const;
  readonly sorts = ['newest', 'oldest', 'title'] as const;

  // The feed is already ordered newest first. Local filters never restart either listener.
  readonly feed = toSignal(
    this.retry.pipe(
      startWith(undefined),
      switchMap(() =>
        this.service.listActiveBroadcasts().pipe(
          switchMap((rows) => {
            const visible = rows.filter(
              (row) => row.solutionId && (row.status === 'active' || row.status === 'paused'),
            );
            if (!visible.length) return of([]);
            return this.service.getSolutionsByIds(visible.map((row) => row.solutionId)).pipe(
              map((solutions) => {
                const byId = new Map(solutions.map((s) => [s.solutionId, s]));
                return visible.map((row) => invitation(row, byId.get(row.solutionId)));
              }),
            );
          }),
          timeout({ first: 15000 }),
          catchError(() => of(null)),
          startWith(undefined),
        ),
      ),
    ),
  );

  private readonly matches = computed(() => {
    const term = this.query().trim().toLowerCase();
    const cards = this.feed() ?? [];
    return term ? cards.filter((card) => card.search.includes(term)) : cards;
  });

  readonly counts = computed(() => {
    const all = this.matches().length;
    const active = this.matches().filter((card) => card.status === 'active').length;
    return { all, active, paused: all - active };
  });

  readonly cards = computed(() => {
    const status = this.status();
    const cards = this.matches().filter((card) => status === 'all' || card.status === status);
    switch (this.sort()) {
      case 'oldest':
        return cards.reverse();
      case 'title':
        return cards.sort((a, b) => a.title.localeCompare(b.title));
      default:
        return cards;
    }
  });

  reset() {
    this.query.set('');
    this.status.set('all');
  }

  useFallback(image: HTMLImageElement, fallback: string) {
    if (image.getAttribute('src') !== fallback) image.src = fallback;
  }
}
