import { Component, DestroyRef, ElementRef, inject, OnInit, ViewChild } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom, from, timeout } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { DataService } from '../../services/data.service';
import { LanguageService } from '../../services/language.service';
import { WelcomeStepsComponent } from '../welcome-steps/welcome-steps.component';
import {
  ContactList,
  CreateSolutionStepsComponent,
  memberContact,
  Role,
} from '../create-solution-steps/create-solution-steps.component';

@Component({
  selector: 'app-create-solution',
  templateUrl: './create-solution.component.html',
  styleUrl: './create-solution.component.css',
  imports: [
    FormsModule,
    TranslateModule,
    RouterLink,
    UpperCasePipe,
    CreateSolutionStepsComponent,
    WelcomeStepsComponent,
  ],
})
export class CreateSolutionComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly data = inject(DataService);
  private readonly service = inject(SolutionService);
  private readonly functions = inject(AngularFireFunctions);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly lifecycle = inject(DestroyRef);
  readonly language = inject(LanguageService);
  @ViewChild(CreateSolutionStepsComponent) people?: CreateSolutionStepsComponent;
  @ViewChild('stage') stage!: ElementRef<HTMLElement>;

  readonly steps = ['focus', 'details', 'people', 'goals', 'review'] as const;
  readonly editableSteps = this.steps.slice(0, -1);
  readonly topics = ['food', 'water', 'energy', 'health', 'education', 'climate'] as const;
  readonly owner = String(this.auth.currentUser?.email || '')
    .trim()
    .toLowerCase();
  readonly lists: Record<Role, ContactList> = {
    team: { members: [], input: '', error: '' },
    reviewers: { members: [], input: '', error: '' },
  };

  step = 0;
  editing = false;
  private reviewersRequested = false;
  loading = false;
  unavailable = false;
  customArea = '';
  topic = '';
  title = '';
  description = '';
  goals: number[] = [];
  none = false;
  busy = false;
  error = '';
  createdId = '';
  failedInvites: string[] = [];

  ngOnInit() {
    window.scrollTo(0, 0);
  }

  get page() {
    return this.steps[this.step];
  }
  get area(): string {
    return this.topic
      ? this.translate.instant('createSolution.topics.' + this.topic)
      : this.customArea.trim();
  }

  get blocked() {
    if (this.busy || this.createdId) return true;
    switch (this.page) {
      case 'focus':
        return !this.area;
      case 'details':
        return !this.title.trim() || !this.description.trim();
      case 'people':
        return false;
      case 'goals':
        return !this.none && this.goals.length === 0;
      case 'review':
        return false;
    }
  }

  choose(topic: string) {
    this.topic = this.topic === topic ? '' : topic;
  }

  move(step: number) {
    if (this.busy || this.createdId || step < 0 || step >= this.steps.length) return;
    this.editing = this.page === 'review' && step < this.step;
    this.step = step;
    this.error = '';
    if (this.page === 'details' && !this.reviewersRequested) void this.suggestReviewers();
    requestAnimationFrame(() => {
      if (this.lifecycle.destroyed) return;
      window.scrollTo({ top: 0, behavior: 'instant' });
      const stage = this.stage.nativeElement;
      stage.querySelector('h1')?.focus({ preventScroll: true });
      if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        stage.querySelector('form')?.animate(
          [
            { opacity: 0.5, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 190, easing: 'ease-out' },
        );
      }
    });
  }

  next() {
    if (this.blocked || this.page === 'review') return;
    if (this.page === 'people') {
      if (!this.people?.commit()) return;
      // Once the author accepts this list, a late response must never change it.
      this.loading = false;
    }
    this.move(this.editing ? this.steps.length - 1 : this.step + 1);
  }

  setGoals(numbers: number[]) {
    this.none = false;
    this.goals = numbers;
  }

  private async suggestReviewers() {
    this.reviewersRequested = true;
    this.loading = true;
    try {
      const candidates = await firstValueFrom(this.auth.getAllOtherUsers(this.owner).pipe(timeout(6000)));
      if (!this.loading || this.lifecycle.destroyed) return;
      const taken = new Set([
        this.owner,
        ...this.lists.team.members.map((m) => m.email),
        ...this.lists.reviewers.members.map((m) => m.email),
      ]);
      const pool = [...candidates];
      let added = 0;
      while (pool.length && added < 3) {
        const [user] = pool.splice(Math.floor(Math.random() * pool.length), 1);
        const { email, avatar } = memberContact(user);
        if (!email || taken.has(email)) continue;
        taken.add(email);
        const first = user.firstName?.trim();
        const last = user.lastName?.trim().slice(0, 1);
        const name = first && !first.includes('@') ? first + (last ? ' ' + last + '.' : '') : '';
        const label = name || this.translate.instant('createSolution.people.reviewer', { number: added + 1 });
        this.lists.reviewers.members.push({ email, label, avatar, suggested: true });
        added++;
      }
    } catch {
      if (this.loading) this.unavailable = true;
    } finally {
      this.loading = false;
    }
  }

  async launch() {
    if (
      this.page !== 'review' ||
      this.busy ||
      this.createdId ||
      !this.area ||
      !this.title.trim() ||
      !this.description.trim() ||
      (!this.none && !this.goals.length) ||
      this.loading
    )
      return;
    if (!this.owner || this.owner !== this.auth.currentUser?.email?.trim().toLowerCase()) {
      this.error = 'accountChanged';
      return;
    }
    const team = this.lists.team.members.map((member) => member.email);
    const reviewers = this.lists.reviewers.members.map((member) => ({ name: member.email }));
    const goals = this.none ? ['None'] : this.goals.map((n) => this.data.getSdgLabel('SDG' + n));
    this.busy = true;
    this.error = '';
    try {
      const created = await this.service.createdNewSolution(
        this.title.trim(),
        this.area,
        this.description.trim(),
        undefined,
        [this.owner, ...team].map((name) => ({ name })),
        reviewers,
        goals,
      );
      this.createdId = created.solutionId;
      if (team.length) await this.invite(team);
      if (!this.lifecycle.destroyed && !this.failedInvites.length) {
        await this.router.navigate(['/dashboard', this.createdId]);
      }
    } catch {
      if (!this.createdId) this.error = 'failed';
    } finally {
      this.busy = false;
    }
  }

  private async invite(emails: string[]) {
    // Keep invitation failures separate from creation so retrying cannot duplicate a project.
    this.failedInvites = emails;
    const users = await firstValueFrom(from(this.auth.getUsersByEmails(emails)).pipe(timeout(8000)));
    const byEmail = new Map(users.map((u) => [u.email?.trim().toLowerCase(), u]));
    const send = this.functions.httpsCallable<object, { success: boolean }>('sendParticipantInvite');
    const owner = this.auth.currentUser;
    const inviterName = [owner.firstName, owner.lastName].filter(Boolean).join(' ') || 'A team member';
    const failed: string[] = [];
    for (let start = 0; start < emails.length; start += 4) {
      const batch = emails.slice(start, start + 4);
      const outcomes = await Promise.allSettled(
        batch.map(async (email) => {
          const user = byEmail.get(email);
          return firstValueFrom(
            send({
              email,
              inviterName,
              recipientName: user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : '',
              title: this.title.trim(),
              description: this.description.trim(),
              image: '',
              path: 'https://globalsolutionlab.com/dashboard/' + this.createdId,
              type: 'solution',
              isNewUser: !user,
            }).pipe(timeout(15000)),
          );
        }),
      );
      outcomes.forEach((result, i) => {
        if (result.status === 'rejected' || !result.value?.success) failed.push(batch[i]);
      });
    }
    this.failedInvites = failed;
  }
}
