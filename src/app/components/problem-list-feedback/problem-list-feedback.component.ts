import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, tap, distinctUntilChanged, map, startWith, Subject, switchMap } from 'rxjs';
import { communityCover } from '../../../../functions/src/solution-cover';
import { Solution } from '../../models/solution';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { LanguageService } from '../../services/language.service';
import { coverFailed, goalNumbers, reviewDate } from '../problem-feedback/review-presentation';

function reviewCard(solution: Solution) {
  const excerpt = String(solution.description || solution.content || '')
    .slice(0, 2600)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    solution,
    image: communityCover(solution),
    goal: goalNumbers(solution)[0],
    date: reviewDate(solution.submissionDate),
    excerpt: /^(true|false|undefined|null)$/i.test(excerpt) ? '' : excerpt.slice(0, 220),
  };
}

@Component({
  selector: 'app-problem-list-feedback',
  templateUrl: './problem-list-feedback.component.html',
  styleUrls: ['./problem-list-feedback.component.css'],
  standalone: false,
})
export class ProblemListFeedbackComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  private readonly service = inject(SolutionService);
  private readonly destroyRef = inject(DestroyRef);
  readonly retry = new Subject<void>();
  readonly coverFailed = coverFailed;
  cards: ReturnType<typeof reviewCard>[] = [];
  results: typeof this.cards = [];
  expanded = window.innerWidth >= 1024;
  loading = true;
  failed = false;
  search = '';
  order = 'newest';

  ngOnInit() {
    window.scrollTo(0, 0);
    this.retry
      .pipe(
        startWith(undefined),
        tap(() => {
          this.loading = true;
          this.failed = false;
        }),
        switchMap(() =>
          this.auth.user$.pipe(
            map((user) => user?.email),
            distinctUntilChanged(),
            switchMap((email) => this.service.getAuthenticatedUserPendingEvaluations(email || '')),
            catchError(() => {
              this.loading = false;
              this.failed = true;
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (data) => {
          this.cards = data.filter((item) => item.finished === 'true').map(reviewCard);
          this.filter();
          this.loading = false;
        },
      });
  }

  filter() {
    const query = this.search.trim().toLowerCase();
    this.results = this.cards
      .filter(({ solution }) => !query || solution.title?.toLowerCase().includes(query))
      .sort((a, b) => {
        if (this.order === 'alphabetical')
          return (a.solution.title || '').localeCompare(b.solution.title || '');
        if (!a.date || !b.date) return Number(!!b.date) - Number(!!a.date);
        return (a.date.getTime() - b.date.getTime()) * (this.order === 'oldest' ? 1 : -1);
      });
  }
}
