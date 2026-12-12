import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import '@angular/common/locales/global/fr';
import { TranslateService } from '@ngx-translate/core';
import { ActivatedRoute } from '@angular/router';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  timeout,
} from 'rxjs';
import { Evaluation, EvaluationHistoryEntry, Solution } from '../../models/solution';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { evaluationCriteria, reviewDate } from '../problem-feedback/review-presentation';
import { invitationCover } from '../../utils/invitation-cover';

function score(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

function ratings(entry?: Evaluation) {
  const criteria = evaluationCriteria.map((key) => ({ key, value: score(entry?.[key]) }));
  return { criteria, average: score(entry?.average) };
}

function round(source: Solution | EvaluationHistoryEntry, number: number) {
  const entries = Array.isArray(source.evaluationDetails) ? source.evaluationDetails.filter(Boolean) : [];
  const summary = ratings(source.evaluationSummary);
  const saved = Number(source.numberofTimesEvaluated);
  const archived = 'archivedAtMs' in source ? source : undefined;
  const date = reviewDate(source.submissionDate);
  return {
    number,
    date,
    archiveLabel: archived?.archivedAtLabel,
    archivedAt: archived?.archivedAtMs,
    count: Math.max(entries.length, Number.isSafeInteger(saved) ? saved : 0),
    summary,
    scored: summary.average !== null || summary.criteria.some((c) => c.value !== null),
    entries,
  };
}

type Round = ReturnType<typeof round>;

@Component({
  selector: 'app-evaluation-summary',
  templateUrl: './evaluation-summary.component.html',
  styleUrls: ['./evaluation-summary.component.css'],
  standalone: false,
})
export class EvaluationSummaryComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly labels = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly solutions = inject(SolutionService);
  private readonly destroy = inject(DestroyRef);
  private readonly profiles = new Map<string, User | null>();
  readonly retry = new Subject<void>();
  id = '';
  expanded = false;
  loading = true;
  solution?: Solution;
  cover = invitationCover({});
  rounds: Round[] = [];
  selected!: Round;
  total = 0;
  showPreview = false;
  reviews: ReturnType<EvaluationSummaryComponent['review']>[] = [];
  commentCount = 0;

  ngOnInit() {
    combineLatest([
      this.route.paramMap.pipe(
        map((params) => params.get('id') || ''),
        distinctUntilChanged(),
      ),
      this.retry.pipe(startWith(undefined)),
    ])
      .pipe(
        switchMap(([id]) => {
          this.id = id;
          this.solution = undefined;
          this.rounds = [];
          this.showPreview = false;
          this.loading = true;
          return this.solutions.getSolution(id).pipe(
            timeout({ first: 15000 }),
            catchError(() => of(undefined)),
          );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((solution) => {
        this.loading = false;
        this.solution = solution && {
          ...solution,
          solutionId: this.id,
          evaluationSummary: solution.evaluationSummary || {},
        };
        if (!solution) return;
        const roundNumber = this.rounds.length ? this.selected.number : 0;
        this.cover = invitationCover(solution);
        const history = Array.isArray(solution.evaluationHistory)
          ? solution.evaluationHistory.filter(Boolean)
          : [];
        this.rounds = [
          round(solution, 0),
          ...history
            .slice()
            .sort((a, b) => (b.archivedAtMs || 0) - (a.archivedAtMs || 0))
            .map((item, i) => round(item, history.length - i)),
        ];
        this.total = this.rounds.reduce((count, r) => count + r.count, 0);
        this.selectRound(roundNumber);
      });
  }

  selectRound(number: number) {
    this.selected = this.rounds.find((r) => r.number === number) || this.rounds[0];
    this.renderReviews();
    // Older reviews store only a UID. Resolve each once, without delaying the report
    // or pairing someone's feedback with an unrelated profile by array position.
    for (const entry of this.selected.entries) {
      const uid = entry.evaluatorId;
      if (
        typeof uid !== 'string' ||
        !uid ||
        entry.isGuest ||
        uid.startsWith('guest-') ||
        uid.includes('/') ||
        entry.evaluator?.profilePicture?.downloadURL ||
        this.profiles.has(uid)
      )
        continue;
      this.profiles.set(uid, null);
      this.auth
        .getAUser(uid)
        .pipe(
          take(1),
          catchError(() => of(null)),
          takeUntilDestroyed(this.destroy),
        )
        .subscribe((user) => {
          if (!user) return;
          this.profiles.set(uid, user);
          if (this.selected.entries.some((e) => e.evaluatorId === uid)) this.renderReviews();
        });
    }
  }

  private renderReviews() {
    this.reviews = this.selected.entries
      .map((entry, index) => this.review(entry, index))
      .sort((a, b) => Number(!!b.comment) - Number(!!a.comment) || (b.date || 0) - (a.date || 0));
    this.commentCount = this.reviews.filter((r) => r.comment).length;
  }

  private review(entry: Evaluation, index: number) {
    const user = this.profiles.get(entry.evaluatorId || '');
    const name = entry.evaluatorName?.trim() || this.nameOf(entry.evaluator) || this.nameOf(user);
    return {
      ...ratings(entry),
      key: this.selected.number + ':' + index,
      index,
      name,
      initial: name.slice(0, 1).toUpperCase() || String(index + 1),
      photo: entry.evaluator?.profilePicture?.downloadURL || user?.profilePicture?.downloadURL,
      date: entry.createdAtMs,
      comment: entry.comment?.trim(),
    };
  }

  private nameOf(user?: User | null) {
    return [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  }
}
