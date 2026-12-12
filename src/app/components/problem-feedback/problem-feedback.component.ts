import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, startWith, Subject, switchMap, takeUntil } from 'rxjs';
import { Evaluation, Solution } from '../../models/solution';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { solutionParticipantEmails } from '../solution-view/solution-reader-content';

import { evaluationCriteria } from './review-presentation';

@Component({
  selector: 'app-problem-feedback',
  templateUrl: './problem-feedback.component.html',
  styleUrls: ['./problem-feedback.component.css'],
  standalone: false,
})
export class ProblemFeedbackComponent implements OnInit, OnDestroy {
  @ViewChild('confirmation') confirmation!: ElementRef<HTMLDialogElement>;
  @ViewChild('success') success!: ElementRef<HTMLDialogElement>;
  atForm = false;
  private readingPosition = 0;
  private panelObserver?: IntersectionObserver;
  @ViewChild('scorePanel', { read: ElementRef })
  set scorePanel(panel: ElementRef<HTMLElement> | undefined) {
    this.panelObserver?.disconnect();
    if (!panel) return;
    this.panelObserver = new IntersectionObserver(
      ([entry]) => {
        this.atForm = entry.isIntersecting;
      },
      { rootMargin: '0px 0px -30% 0px' },
    );
    this.panelObserver.observe(panel.nativeElement);
  }
  private readonly destroy$ = new Subject<void>();
  readonly retry = new Subject<void>();
  readonly criteria = evaluationCriteria;
  values = this.criteria.map(() => 0);
  loading = true;
  unavailable = false;
  expanded = false;
  id = '';
  userSolution: Solution = {};
  user: User = {};
  teamMembers: User[] = [];
  private membersKey = '';
  comment = '';
  suggestionsExpanded = false;
  hasZeroScores = false;
  hasAllZeroScores = false;
  evaluation: Evaluation = {};
  evaluationDetails: Evaluation[] = [];
  submitError: string | null = null;
  isLoggedIn = false;
  guestMode = false;
  guestName = '';
  guestEmail = '';
  commentRequired = false;
  guestNameRequired = false;
  guestEmailInvalid = false;
  isSubmitting = false;

  constructor(
    public auth: AuthService,
    private activatedRoute: ActivatedRoute,
    private solution: SolutionService,
    private router: Router,
    private fns: AngularFireFunctions,
  ) {}

  ngOnInit() {
    this.auth.user$.pipe(takeUntil(this.destroy$)).subscribe((user: User | null) => {
      this.isLoggedIn = !!user?.uid;
      this.user = user || {};
    });
    this.activatedRoute.paramMap
      .pipe(
        map((params) => params.get('id') || ''),
        distinctUntilChanged(),
        switchMap((id) => {
          this.id = id;
          this.atForm = false;
          this.readingPosition = 0;
          this.confirmation?.nativeElement.close();
          this.success?.nativeElement.close();
          this.values = this.criteria.map(() => 0);
          this.comment = '';
          this.suggestionsExpanded = false;
          this.commentRequired = false;
          this.submitError = null;
          this.membersKey = '';
          this.teamMembers = [];
          window.scrollTo(0, 0);
          return this.retry.pipe(
            startWith(undefined),
            switchMap(() => {
              this.loading = true;
              return this.solution.getSolution(id).pipe(catchError(() => of(undefined)));
            }),
          );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((data) => {
        this.loading = false;
        this.unavailable = !data;
        if (!data) return;
        this.userSolution = { ...data, solutionId: this.id };
        this.evaluationDetails = data.evaluationDetails || [];
        const emails = solutionParticipantEmails(data.participants);
        const key = emails.join(',');
        if (this.membersKey !== key) {
          this.membersKey = key;
          this.teamMembers = [];
          this.auth
            .getUsersByEmails(emails)
            .then((users) => {
              if (this.membersKey === key) this.teamMembers = users;
            })
            .catch(() => {
              this.membersKey = '';
            });
        }
      });
  }

  ngOnDestroy() {
    this.panelObserver?.disconnect();
    this.destroy$.next();
    this.destroy$.complete();
  }

  toggleReading() {
    if (this.atForm) {
      window.scrollTo({
        top: this.readingPosition,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    } else {
      this.readingPosition = window.scrollY;
      this.jump('feedback-form-section');
    }
  }

  jump(id: string) {
    const target = document.getElementById(id);
    if (id === 'feedback-form-section' && target && getComputedStyle(target).position === 'sticky') {
      target.querySelector('input')?.focus();
      return;
    }
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: id === 'feedback-form-section' ? 'start' : 'nearest',
    });
  }

  toggleSuggestions(field: HTMLTextAreaElement) {
    this.suggestionsExpanded = !this.suggestionsExpanded;
    field.focus({ preventScroll: true });
    if (this.suggestionsExpanded) {
      requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
    }
  }

  continueAsGuest() {
    this.guestMode = true;
    this.submitError = null;
    setTimeout(() => this.jump('guest-name-input'));
  }

  goToLoginForFeedback() {
    const redirectTo = this.router.url;
    this.auth.setRedirectUrl(redirectTo);
    sessionStorage.setItem('redirectTo', redirectTo);
    this.router.navigate(['/login'], { queryParams: { redirectTo } });
  }

  makeSureBeforeSubmit() {
    this.submitError = null;
    this.commentRequired = this.comment.trim().length === 0;

    if (this.commentRequired) {
      this.jump('strategyComment');
      return;
    }

    this.guestNameRequired = false;
    this.guestEmailInvalid = false;

    if (!this.isLoggedIn) {
      if (!this.guestMode) {
        this.jump('feedback-form-section');
        return;
      }

      this.guestNameRequired = this.guestName.trim().length === 0;
      this.guestEmailInvalid = !this.isValidEmail(this.guestEmail);

      if (this.guestNameRequired || this.guestEmailInvalid) {
        this.jump(this.guestNameRequired ? 'guest-name-input' : 'guest-email-input');
        return;
      }
    }

    this.hasZeroScores = this.values.some((v) => v === 0);
    this.hasAllZeroScores = this.values.every((v) => v === 0);
    this.confirmation.nativeElement.showModal();
  }
  async submitEvaluation() {
    this.evaluation = this.mapNumbersToEvaluation(this.values);

    const nextEvaluationDetails = [...this.evaluationDetails, this.evaluation];
    const nextEvaluationSummary = this.calculateAverageEvaluation(nextEvaluationDetails);
    const nextEvaluationCount = (Number(this.userSolution.numberofTimesEvaluated || '0') + 1).toString();

    const updatedSolution: Solution = {
      ...this.userSolution,
      evaluationSummary: nextEvaluationSummary,
      evaluationDetails: nextEvaluationDetails,
      numberofTimesEvaluated: nextEvaluationCount,
      evaluators: this.buildUpdatedEvaluators(),
    };

    try {
      await this.solution.addEvaluation(updatedSolution);
      this.userSolution = updatedSolution;
      this.evaluationDetails = nextEvaluationDetails;

      this.comment = '';
      this.submitError = null;
    } catch (error) {
      this.submitError = 'submit_failed';
      console.error('An error occurred while submitting the evaluation.', error);
      throw error;
    }
    try {
      this.sendSolutionEvaluationCompleteEmail();
    } catch (error) {
      console.error('Feedback saved, but team notification failed.', error);
    }
  }

  buildUpdatedEvaluators() {
    const existingEvaluators = [...(this.userSolution.evaluators || [])];

    if (!this.isLoggedIn || !this.auth.currentUser?.email) {
      return existingEvaluators;
    }

    return existingEvaluators.map((element) => {
      if (element.name === this.auth.currentUser.email) {
        return { ...element, evaluated: 'true' };
      }
      return element;
    });
  }

  mapNumbersToEvaluation(numbers: number[]): Evaluation {
    if (numbers.length !== 6) {
      throw new Error('Expected six scores.');
    }

    const average = this.findAverage(numbers);
    const guestSubmission = !this.isLoggedIn;
    const currentUser = this.auth.currentUser;
    const evaluatorName = guestSubmission ? this.guestName.trim() : this.getLoggedInDisplayName();
    const evaluatorEmail = guestSubmission ? this.guestEmail.trim() : currentUser?.email || '';

    return {
      evaluatorId: guestSubmission ? `guest-${Date.now()}` : currentUser?.uid || `user-${Date.now()}`,
      evaluatorName,
      evaluatorEmail,
      isGuest: guestSubmission,
      createdAtMs: Date.now(),
      average: average.toString(),
      achievable: numbers[0].toString(),
      feasible: numbers[1].toString(),
      ecological: numbers[2].toString(),
      economical: numbers[3].toString(),
      equitable: numbers[4].toString(),
      understandable: numbers[5].toString(),
      comment: this.comment.trim(),
      evaluator: guestSubmission
        ? ({
            firstName: evaluatorName,
            email: evaluatorEmail,
          } as User)
        : ({
            uid: currentUser?.uid,
            firstName: currentUser?.firstName,
            lastName: currentUser?.lastName,
            email: currentUser?.email,
            profilePicture: currentUser?.profilePicture,
          } as User),
    };
  }

  findAverage(values: number[]) {
    return Math.ceil(values.reduce((x, y) => x + y, 0) / values.length);
  }

  calculateAverageEvaluation(evaluations: Evaluation[]): Evaluation {
    const keys = this.criteria;

    const sums = keys.reduce<{ [key in keyof Evaluation]?: number }>((acc, key) => {
      acc[key] = evaluations.reduce((sum, ev) => sum + Number(ev[key]), 0);
      return acc;
    }, {});

    const averages = Object.fromEntries(
      Object.entries(sums).map(([key, value]) => [key, Math.ceil(value! / evaluations.length)]),
    );

    const average = Math.ceil(keys.reduce((sum, key) => sum + (averages[key] ?? 0), 0) / keys.length);

    return {
      evaluatorId: 'aggregate',
      average: average.toString(),
      ...Object.fromEntries(Object.entries(averages).map(([key, value]) => [key, value!.toString()])),
    };
  }

  async accept() {
    if (this.isSubmitting) return;
    this.isSubmitting = true;
    try {
      await this.submitEvaluation();
      this.confirmation.nativeElement.close();
      this.success.nativeElement.showModal();
    } catch {
      this.confirmation.nativeElement.close();
      this.jump('strategyComment');
    } finally {
      this.isSubmitting = false;
    }
  }

  sendSolutionEvaluationCompleteEmail() {
    const solutionEvaluationComplete = this.fns.httpsCallable('solutionEvaluationComplete');
    const submitterName = this.getSubmitterDisplayName();

    this.teamMembers.forEach((team) => {
      const emailData = {
        email: team.email,
        subject: `${submitterName} has evaluated your solution: ${this.userSolution.title}`,
        path: `https://newworld-game.org/evaluation-summary/${this.userSolution.solutionId}`,
      };

      solutionEvaluationComplete(emailData).subscribe(
        (result) => {
          console.log('Email sent:', result);
        },
        (error) => {
          console.error('Error sending email:', error);
        },
      );
    });
  }
  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  private getLoggedInDisplayName(): string {
    const firstName = this.auth.currentUser?.firstName || '';
    const lastName = this.auth.currentUser?.lastName || '';
    const fullName = `${firstName} ${lastName}`.trim();

    return fullName || this.auth.currentUser?.email || 'Authenticated user';
  }

  private getSubmitterDisplayName(): string {
    if (!this.isLoggedIn) {
      return this.guestName.trim() || 'A guest evaluator';
    }

    return this.getLoggedInDisplayName();
  }
}
