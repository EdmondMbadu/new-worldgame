import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { Solution } from '../../models/solution';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { TimeService } from '../../services/time.service';
import { LanguageService } from '../../services/language.service';
import { communityCover } from '../../../../functions/src/solution-cover';
import { communityShareUrl, openSolutionShare } from '../../utils/solution-share';
import { prepareReaderContent, ReaderContent } from '../solution-view/solution-reader-content';
import {
  evaluationCriteria,
  coverFailed,
  goalNumbers,
  reviewDate,
} from '../problem-feedback/review-presentation';

@Component({
  selector: 'app-solution-evaluation',
  templateUrl: './solution-evaluation.component.html',
  styleUrls: ['../solution-view/solution-reader-prose.css', './solution-evaluation.component.css'],
  standalone: false,
})
export class SolutionEvaluationComponent implements OnChanges, OnDestroy {
  @Input() currentSolution: Solution = {};
  @Input() teamMembers: User[] = [];
  @Input() user: User = {};
  @Output() feedback = new EventEmitter<void>();
  @Output() requestLogin = new EventEmitter<void>();
  @ViewChild('report') report?: ElementRef<HTMLElement>;
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly solution = inject(SolutionService);
  private readonly time = inject(TimeService);
  readonly language = inject(LanguageService);
  readonly coverFailed = coverFailed;
  readonly reviewDate = reviewDate;
  private shareDialog?: HTMLDialogElement;
  private lastHtml?: string;
  reading?: ReaderContent;
  date: Date | null = null;
  cover = '';
  goals: number[] = [];
  comment = '';
  posting = false;
  liking = false;
  failed = false;
  readonly authors = new Map<string, User>();
  readonly measures = evaluationCriteria;

  ngOnChanges() {
    const item = this.currentSolution;
    this.date = reviewDate(item.submissionDate);
    this.cover = communityCover(item);
    this.goals = goalNumbers(item);
    const html = item.content || item.description || '';
    if (this.lastHtml !== html) {
      this.lastHtml = html;
      this.reading = prepareReaderContent(html, document);
    }
    for (const comment of item.comments || []) {
      const id = comment.authorId;
      if (!id || comment.authorName || this.authors.has(id)) continue;
      this.authors.set(id, {});
      this.auth
        .getAUser(id)
        .pipe(take(1), takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (author) => this.authors.set(id, author || {}),
          error: () => this.authors.delete(id),
        });
    }
  }

  ngOnDestroy() {
    this.shareDialog?.close();
  }

  jumpTo(id: string) {
    const anchor = this.reading?.anchors?.find((entry) => entry.id === id);
    if (!anchor) return;
    const element = this.report?.nativeElement.querySelector<HTMLElement>('.' + anchor.key);
    if (!element) return;
    element.tabIndex = -1;
    element.focus({ preventScroll: true });
    element.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  followAnchor(event: MouseEvent) {
    const href = (event.target as Element)?.closest('a')?.getAttribute('href');
    if (!href?.startsWith('#')) return;
    event.preventDefault();
    this.jumpTo(href.slice(1));
  }

  get liked() {
    return !!this.user.uid && !!this.currentSolution.likes?.includes(this.user.uid);
  }

  async addLike() {
    if (!this.user.uid) return this.requestLogin.emit();
    if (this.liking) return;
    const likes = this.currentSolution.likes || [];
    this.liking = true;
    this.failed = false;
    try {
      if (this.liked) {
        await this.solution.removeLikes({
          ...this.currentSolution,
          likes: likes.filter((id) => id !== this.user.uid),
        });
      } else {
        await this.solution.addLikes({ ...this.currentSolution, likes: [...likes, this.user.uid] });
      }
    } catch {
      this.failed = true;
    } finally {
      this.liking = false;
    }
  }

  share() {
    const item = this.currentSolution;
    if (!item.solutionId) return;
    this.shareDialog = openSolutionShare({
      title: item.title || 'Global Solutions Lab',
      url: communityShareUrl('/solution-view', item.solutionId),
      image: this.cover,
      french: this.language.currentLanguage === 'fr',
      onShare: () => {
        void this.solution.addNumShare(item).catch(() => {
          this.failed = true;
        });
      },
    });
  }

  async addComment() {
    if (!this.user.uid) return this.requestLogin.emit();
    if (!this.comment.trim() || this.posting) return;
    const comment = {
      authorId: this.user.uid,
      date: this.time.todaysDate(),
      content: this.comment.trim(),
      likes: '0',
      dislikes: '0',
    };
    this.posting = true;
    this.failed = false;
    try {
      await this.solution.addCommentToSolution(this.currentSolution, [
        ...(this.currentSolution.comments || []),
        comment,
      ]);
      this.comment = '';
    } catch {
      this.failed = true;
    } finally {
      this.posting = false;
    }
  }
}
