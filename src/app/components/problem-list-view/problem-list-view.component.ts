import { Component, ElementRef, NgZone, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { ActivatedRoute } from '@angular/router';
import { Router } from '@angular/router';
import { Subscription, timeout } from 'rxjs';
import { communityCover, fallbackCover } from '../../../../functions/src/solution-cover';
import { communityShareUrl, openSolutionShare } from 'src/app/utils/solution-share';
import { Solution } from 'src/app/models/solution';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { PresenceService } from 'src/app/services/presence.service';
import { SolutionService } from 'src/app/services/solution.service';
import {
  isSolutionOwner,
  solutionOwnerIdentity,
} from 'src/app/utils/solution-ownership';

interface SolutionMember {
  email: string;
  displayName: string;
  uid?: string;
  lastActiveAt?: string;
}

const SOLUTION_BATCH_SIZE = 18;
type SolutionFilter = 'all' | 'pending' | 'submitted';

@Component({
    selector: 'app-problem-list-view',
    templateUrl: './problem-list-view.component.html',
    styleUrls: ['./problem-list-view.component.css'],
    standalone: false
})
export class ProblemListViewComponent implements OnInit, OnDestroy {
  solutions: Solution[] = [];
  pendingSolutions: Solution[] = [];
  filteredSolutions: Solution[] = [];
  @ViewChild('briefDialog', { static: true }) briefDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('confirmDialog', { static: true }) confirmDialog!: ElementRef<HTMLDialogElement>;
  readonly filters = ['all', 'pending', 'submitted'] as const;
  visibleSolutions: Solution[] = [];
  private limit = SOLUTION_BATCH_SIZE;
  readonly autoLoad = typeof IntersectionObserver !== 'undefined';
  private moreObserver?: IntersectionObserver;

  @ViewChild('moreSolutions')
  set moreSolutions(trigger: ElementRef<HTMLElement> | undefined) {
    this.moreObserver?.disconnect();
    this.moreObserver = undefined;
    if (!trigger || !this.autoLoad) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (this.moreObserver === observer && entry.isIntersecting) {
        this.zone.run(() => this.showMore());
      }
    }, { rootMargin: '0px 0px 360px 0px' });
    this.moreObserver = observer;
    observer.observe(trigger.nativeElement);
  }
  private shareDialog?: HTMLDialogElement;
  private presenceTimer?: ReturnType<typeof setTimeout>;
  private readonly cards = new WeakMap<Solution, {
    image: string; excerpt: string; date: string; count: number;
    submitted: boolean; owned: boolean; public: boolean;
  }>();

  cardInfo(item: Solution) {
    let card = this.cards.get(item);
    if (!card) {
      card = {
        image: communityCover(item), excerpt: this.previewText(item), date: this.getSolutionDate(item),
        count: this.participantCount(item), submitted: this.isSubmitted(item), owned: this.isOwnerOfSolution(item),
        public: item.feedEligible === true && item.isPrivate === false && item.communityVisibility !== 'private',
      };
      this.cards.set(item, card);
    }
    return card;
  }

  coverFailed(event: Event, item: Solution): void {
    const image = event.target as HTMLImageElement;
    const fallback = fallbackCover(item);
    if (image.getAttribute('src') === fallback) image.hidden = true;
    else image.src = fallback;
  }

  share(item: Solution): void {
    if (!item.solutionId || !this.cardInfo(item).public) return;
    this.shareDialog = openSolutionShare({
      title: item.title || 'Community solution', image: this.cardInfo(item).image,
      url: communityShareUrl(this.isSubmitted(item) ? '/solution-view' : '/solution-preview', item.solutionId),
      french: document.documentElement.lang.startsWith('fr'),
    });
  }

  private readonly dateFormatter = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  private readonly timeFormatter = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  confirmationDeleteSolution: boolean = false;
  confirmationLeaveSolution: boolean = false;
  currentSolution?: Solution;
  pending: number = 0;
  searchTerm = '';
  solutionFilter: SolutionFilter = 'all';
  readonly viewMode = signal<'list' | 'grid'>('grid');
  readonly discoveryGoals = Array.from({ length: 17 }, (_, i) => i + 1);
  weeklyDiscoveryEnabled = false;
  discoveryGoal = 0;
  discoveryError = false;
  weeklyBriefSolutionId = '';
  weeklyBriefSavingId = '';
  weeklyBriefMessage = '';
  weeklyBriefError = '';
  weeklyBriefSolutionSearch = '';
  weeklyBriefModalOpen = false;
  onlineCountBySolutionId = new Map<string, number>();
  onlineMembersBySolutionId = new Map<string, SolutionMember[]>();
  private memberByEmail = new Map<string, SolutionMember | null>();
  private memberByUid = new Map<string, SolutionMember>();
  private solutionMemberUids = new Map<string, string[]>();
  private memberLastActiveByUid = new Map<string, string | undefined>();
  private solutionsSub?: Subscription;
  private presenceSub = new Subscription();
  private watchedUids = new Set<string>();
  private onlineUids = new Set<string>();
  private readonly pageSubscriptions = new Subscription();
  private presenceRequest = 0;
  private rosterKey = '';
  loadingSolutions = true;
  solutionsLoadFailed = false;

  constructor(
    public auth: AuthService,
    private solution: SolutionService,
    private router: Router,
    private afs: AngularFirestore,
    private route: ActivatedRoute,
    private presence: PresenceService,
    private zone: NgZone
  ) {}

  loadSolutions(): void {
    this.loadingSolutions = true;
    this.solutionsLoadFailed = false;
    this.solutionsSub?.unsubscribe();
    this.solutionsSub = this.solution.getAuthenticatedUserAllSolutions(
      this.auth.currentUser?.email,
      true
    ).pipe(timeout({ first: 15000 })).subscribe({
      next: (solutions) => {
        this.solutions = solutions;
        this.findPendingSolutions();
        this.loadingSolutions = false;
        this.applySolutionFilters();
      },
      error: (error) => {
        console.warn('Unable to load your solutions:', error);
        this.loadingSolutions = false;
        this.solutionsLoadFailed = true;
      },
    });
  }
  ngOnInit(): void {
    window.scroll(0, 0);
    try { if (localStorage.getItem('gsl.solutions.view') === 'list') this.viewMode.set('list'); } catch {}
    this.loadSolutions();
    this.pageSubscriptions.add(this.route.queryParamMap.subscribe((params) => {
      if (params.get('weeklyBrief') === '1') {
        this.openWeeklyBriefModal();
      }
    }));
    this.pageSubscriptions.add(this.auth.getObservableUser().subscribe((user) => {
      if (!user) return;
      this.weeklyDiscoveryEnabled = user.weeklyDiscoveryEnabled === true;
      this.discoveryGoal = user.weeklyDiscoveryGoal || 0;
      this.weeklyBriefSolutionId = user.weeklyBriefSolutionId || '';
    }));
  }

  ngOnDestroy(): void {
    this.moreSolutions = undefined;
    clearTimeout(this.presenceTimer);
    this.shareDialog?.close();
    this.pageSubscriptions.unsubscribe();
    this.solutionsSub?.unsubscribe();
    this.presenceSub.unsubscribe();
  }

  isOwnerOfSolution(solution: Solution): boolean {
    return isSolutionOwner(solution, this.auth.currentUser);
  }

  findPendingSolutions() {
    this.pendingSolutions = [];

    for (let s of this.solutions) {
      if (!this.isSubmitted(s)) {
        this.pendingSolutions.push(s);
      }
    }
    this.pending = this.pendingSolutions.length;
  }
  toggleConfirmationDeleteSolution() {
    this.confirmationDeleteSolution = !this.confirmationDeleteSolution;
    if (this.confirmationDeleteSolution) this.confirmDialog.nativeElement.showModal();
    else this.confirmDialog.nativeElement.close();
  }
  toggleConfirmationLeaveSolution() {
    this.confirmationLeaveSolution = !this.confirmationLeaveSolution;
    if (this.confirmationLeaveSolution) this.confirmDialog.nativeElement.showModal();
    else this.confirmDialog.nativeElement.close();
  }
  submitDeleteSolution() {
    this.solution.deleteSolution(this.currentSolution!.solutionId!);
    this.toggleConfirmationDeleteSolution();
    this.router.navigate(['/home']);
  }

  submitLeaveSolution() {
    this.removeParticipantFromSolution(this.auth.currentUser.email!);
  }
  removeParticipantFromSolution(email: string) {
    // Ensure participants array exists
    if (
      (this.currentSolution && !this.currentSolution.participants) ||
      !Array.isArray(this.currentSolution!.participants)
    ) {
      alert('No participants found!');
      return;
    }

    // Filter out the participant to be removed
    const updatedParticipants = this.currentSolution!.participants.filter(
      (participant: any) => participant.name !== email
    );

    // Update the solution's participants
    this.solution
      .addParticipantsToSolution(
        updatedParticipants,
        this.currentSolution!.solutionId!
      )
      .then(() => {
        alert(`Successfully removed ${email} from the solution.`);
        this.toggleConfirmationLeaveSolution();
        // this.router.navigate(['/home']);
      })
      .catch((error) => {
        console.error('Error occurred while removing a team member:', error);
        alert('Error occurred while removing a team member. Try again!');
      });
  }

  receiveConfirmationDelete(eventData: Solution) {
    this.currentSolution = eventData;
    this.toggleConfirmationDeleteSolution();
  }

  receiveLeaveSolution(eventData: Solution) {
    this.currentSolution = eventData;
    this.toggleConfirmationLeaveSolution();
  }
  isSidebarOpen = window.innerWidth >= 1024;

  /** search */
  applySolutionFilters() {
    const t = this.searchTerm.trim().toLowerCase();
    this.filteredSolutions = this.solutions.filter((solution) => {
      const matchesStatus =
        this.solutionFilter === 'all' ||
        (this.solutionFilter === 'submitted' && this.isSubmitted(solution)) ||
        (this.solutionFilter === 'pending' && !this.isSubmitted(solution));
      const matchesSearch =
        !t || (solution.title || '').toLowerCase().includes(t);
      return matchesStatus && matchesSearch;
    });
    this.updateVisibleSolutions();
  }

  private updateVisibleSolutions(): void {
    this.visibleSolutions = this.filteredSolutions.slice(0, this.limit);
    if (this.loadingSolutions) return;
    // Coalesce live updates and typing before resolving profiles for rendered cards.
    clearTimeout(this.presenceTimer);
    this.presenceTimer = setTimeout(() => void this.refreshPresenceForSolutions(), 180);
  }

  showMore(): void {
    if (this.visibleSolutions.length >= this.filteredSolutions.length) return;
    this.limit += SOLUTION_BATCH_SIZE;
    this.updateVisibleSolutions();
  }

  onSearchTermChange(value: string) {
    this.limit = SOLUTION_BATCH_SIZE;
    this.searchTerm = value;
    this.applySolutionFilters();
  }

  get submittedCount(): number {
    return this.solutions.length - this.pending;
  }

  setSolutionFilter(filter: SolutionFilter) {
    this.limit = SOLUTION_BATCH_SIZE;
    this.solutionFilter = filter;
    this.applySolutionFilters();
  }

  isSubmitted(solution: Solution): boolean {
    const value = (solution as unknown as { finished?: unknown }).finished;
    return (
      value === true ||
      value === 1 ||
      String(value).trim().toLowerCase() === 'true'
    );
  }

  solutionStatusKey(solution: Solution): string {
    return this.isSubmitted(solution)
      ? 'problemListView.status.submitted'
      : 'problemListView.status.pending';
  }

  toggleAside() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  setViewMode(mode: 'list' | 'grid') {
    this.viewMode.set(mode);
    try { localStorage.setItem('gsl.solutions.view', mode); } catch {}
  }

  isWeeklyBriefSelected(solution: Solution): boolean {
    return !!solution.solutionId && solution.solutionId === this.weeklyBriefSolutionId;
  }

  get filteredWeeklyBriefSolutions(): Solution[] {
    const term = this.weeklyBriefSolutionSearch.trim().toLowerCase();
    if (!term) {
      return this.pendingSolutions;
    }
    return this.pendingSolutions.filter((solution) => {
      const title = (solution.title || '').toLowerCase();
      const description = (solution.description || '').toLowerCase();
      const area = (solution.solutionArea || '').toLowerCase();
      return (
        title.includes(term) ||
        description.includes(term) ||
        area.includes(term)
      );
    });
  }

  openWeeklyBriefModal(event?: Event) {
    event?.stopPropagation();
    this.weeklyBriefModalOpen = true;
    this.briefDialog.nativeElement.showModal();
    this.weeklyBriefSolutionSearch = '';
  }

  closeWeeklyBriefModal() {
    this.weeklyBriefModalOpen = false;
    this.weeklyBriefSolutionSearch = '';
  }

  async saveDiscovery(enabled: boolean, goal: number) {
    const user = this.auth.currentUser;
    if (!user?.uid || this.weeklyBriefSavingId) return;
    this.weeklyBriefSavingId = 'discovery';
    this.discoveryError = false;
    try {
      await this.afs.doc(`users/${user.uid}`).update({ weeklyDiscoveryEnabled: enabled, weeklyDiscoveryGoal: goal });
      this.discoveryGoal = user.weeklyDiscoveryGoal = goal;
      this.weeklyDiscoveryEnabled = user.weeklyDiscoveryEnabled = enabled;
    } catch {
      this.discoveryError = true;
    } finally {
      this.weeklyBriefSavingId = '';
    }
  }

  async saveWeeklyBriefSolution(solution: Solution, event?: Event) {
    event?.stopPropagation();
    this.weeklyBriefMessage = '';
    this.weeklyBriefError = '';

    if (!solution.solutionId) {
      this.weeklyBriefError = 'This solution cannot be selected yet.';
      return;
    }

    const uid = this.auth.currentUser?.uid;
    if (!uid) {
      this.weeklyBriefError = 'Please sign in again before saving your weekly brief choice.';
      return;
    }

    this.weeklyBriefSavingId = solution.solutionId;
    try {
      const title = solution.title || 'Untitled Solution';
      await this.afs.doc(`users/${uid}`).set(
        {
          weeklyBriefSolutionId: solution.solutionId,
          weeklyBriefSolutionTitle: title,
          weeklyBriefSolutionUpdatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      this.weeklyBriefSolutionId = solution.solutionId;
      this.auth.currentUser.weeklyBriefSolutionId = solution.solutionId;
      this.auth.currentUser.weeklyBriefSolutionTitle = title;
      this.weeklyBriefMessage = `${title} is now your weekly brief solution.`;
    } catch (error: any) {
      console.error('Unable to save weekly brief solution', error);
      this.weeklyBriefError =
        error?.message || 'Unable to save your weekly brief solution right now.';
    } finally {
      this.weeklyBriefSavingId = '';
    }
  }

  selectWeeklyBriefSolution(solution: Solution, event?: Event) {
    event?.stopPropagation();
    this.weeklyBriefSolutionSearch = '';
    void this.saveWeeklyBriefSolution(solution, event);
  }

  selectWeeklyBriefFallback(event?: Event) {
    event?.stopPropagation();
    this.weeklyBriefSolutionSearch = '';
    void this.clearWeeklyBriefSolution(event);
  }

  async clearWeeklyBriefSolution(event?: Event) {
    event?.stopPropagation();
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;

    this.weeklyBriefMessage = '';
    this.weeklyBriefError = '';
    this.weeklyBriefSavingId = '__clear__';
    try {
      await this.afs.doc(`users/${uid}`).set(
        {
          weeklyBriefSolutionId: '',
          weeklyBriefSolutionTitle: '',
          weeklyBriefSolutionUpdatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      this.weeklyBriefSolutionId = '';
      this.auth.currentUser.weeklyBriefSolutionId = '';
      this.auth.currentUser.weeklyBriefSolutionTitle = '';
      this.weeklyBriefMessage =
        'Weekly brief choice cleared. The weekly sender will use its fallback rule.';
    } catch (error: any) {
      console.error('Unable to clear weekly brief solution', error);
      this.weeklyBriefError =
        error?.message || 'Unable to clear your weekly brief solution right now.';
    } finally {
      this.weeklyBriefSavingId = '';
    }
  }

  getSolutionDate(solution: Solution): string {
    const raw =
      (this.isSubmitted(solution) ? solution.submissionDate : undefined) ||
      solution.creationDate ||
      solution.createdAt ||
      solution.updatedAt ||
      solution.submissionDate;
    return this.formatFriendlyDate(raw);
  }

  participantCount(solution: Solution): number {
    return this.solutionMemberEmails(solution).length || (solution.authorAccountId ? 1 : 0);
  }

  onlineMembers(solution: Solution): SolutionMember[] {
    return this.onlineMembersBySolutionId.get(this.solutionKey(solution)) || [];
  }

  onlineMemberNames(solution: Solution): string {
    return this.onlineMembers(solution)
      .slice(0, 3)
      .map((member) => member.displayName)
      .join(', ');
  }

  previewText(solution: Solution): string {
    const text = solution.description ?? solution.content;
    if (typeof text !== 'string') {
      return '';
    }
    const withoutTags = text.slice(0, 4096).replace(/<[^>]*>/g, ' ');
    const normalized = withoutTags.replace(/\s+/g, ' ').trim();
    if (!normalized || /^(true|false|null|undefined)$/i.test(normalized)) {
      return '';
    }
    return normalized.length > 160
      ? `${normalized.slice(0, 157)}…`
      : normalized;
  }

  private formatFriendlyDate(raw: unknown): string {
    if (raw === undefined || raw === null) {
      return 'Date unavailable';
    }
    if (raw instanceof Date && !isNaN(raw.getTime())) {
      return this.composeDate(raw, true);
    }
    if (typeof raw === 'object' && 'seconds' in (raw as any)) {
      const seconds = Number((raw as any).seconds);
      const nanoseconds = Number((raw as any).nanoseconds ?? 0);
      const date = new Date(seconds * 1000 + nanoseconds / 1e6);
      if (!isNaN(date.getTime())) {
        return this.composeDate(date, true);
      }
    }
    const value = String(raw).trim();
    if (!value) {
      return 'Date unavailable';
    }
    const parsed = this.normalizeDate(value);
    if (!parsed) {
      return value;
    }
    return this.composeDate(
      parsed,
      this.containsTimeInformation(value, parsed)
    );
  }

  private normalizeDate(raw: string): Date | undefined {
    const numeric = Number(raw);
    if (!Number.isNaN(numeric)) {
      const ms = raw.length === 10 ? numeric * 1000 : numeric;
      const date = new Date(ms);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    let date = new Date(raw);
    if (!isNaN(date.getTime())) {
      return date;
    }

    const patternMDY = raw.match(
      /^(\d{1,2})-(\d{1,2})-(\d{4})(?:-(\d{1,2})-(\d{1,2})-(\d{1,2}))?$/
    );
    if (patternMDY) {
      const [, month, day, year, hour, minute, second] = patternMDY;
      date = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        hour ? Number(hour) : 0,
        minute ? Number(minute) : 0,
        second ? Number(second) : 0
      );
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    const patternYMD = raw.match(
      /^(\d{4})-(\d{1,2})-(\d{1,2})(?:-(\d{1,2})-(\d{1,2})-(\d{1,2}))?$/
    );
    if (patternYMD) {
      const [, year, month, day, hour, minute, second] = patternYMD;
      date = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        hour ? Number(hour) : 0,
        minute ? Number(minute) : 0,
        second ? Number(second) : 0
      );
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    const patternSlash = raw.match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/
    );
    if (patternSlash) {
      const [, month, day, year, hour, minute] = patternSlash;
      date = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        hour ? Number(hour) : 0,
        minute ? Number(minute) : 0
      );
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    return undefined;
  }

  private async refreshPresenceForSolutions(): Promise<void> {
    const roster = this.visibleSolutions.map((solution) => ({
      solution,
      key: this.solutionKey(solution),
      emails: this.solutionMemberEmails(solution).sort(),
      owner: solutionOwnerIdentity(solution),
    }));
    const rosterKey = JSON.stringify(roster.map(({ key, emails, owner }) => [
      key, emails, owner?.authorAccountId, owner?.authorName,
    ]));
    if (this.rosterKey === rosterKey) return;
    this.rosterKey = rosterKey;
    const request = ++this.presenceRequest;
    const emails = [...new Set(roster.flatMap((entry) => entry.emails))];
    await this.resolveMembersByEmail(emails);
    if (this.pageSubscriptions.closed || request !== this.presenceRequest) return;

    const allUids = new Set<string>();
    this.solutionMemberUids.clear();
    this.memberLastActiveByUid.clear();
    this.memberByUid.clear();

    roster.forEach(({ solution, key, emails, owner }) => {
      const uids = new Set<string>();

      emails.forEach((email) => {
        const member = this.memberByEmail.get(this.normalizeEmail(email));
        if (!member?.uid) return;
        uids.add(member.uid);
        this.memberByUid.set(member.uid, member);
        this.memberLastActiveByUid.set(member.uid, member.lastActiveAt);
      });

      if (owner?.authorAccountId) {
        uids.add(owner.authorAccountId);
        const authorMember = this.memberFromSolutionAuthor(solution);
        if (authorMember) {
          this.memberByUid.set(owner.authorAccountId, authorMember);
        }
      }

      const uidList = Array.from(uids);
      this.solutionMemberUids.set(key, uidList);
      uidList.forEach((uid) => allUids.add(uid));
    });

    // Scrolling only adds cards, so keep existing connections. Rebuild on removals.
    if ([...this.watchedUids].some(uid => !allUids.has(uid))) {
      this.presenceSub.unsubscribe();
      this.presenceSub = new Subscription();
      this.watchedUids.clear();
      this.onlineUids.clear();
    }
    const added = [...allUids].filter(uid => !this.watchedUids.has(uid));
    this.watchedUids = allUids;
    this.updateOnlineMembers();
    if (!added.length) return;
    this.presenceSub.add(this.presence.watchOnlineUids$(added, this.memberLastActiveByUid)
      .subscribe(online => {
        for (const uid of added) {
          if (online.has(uid)) this.onlineUids.add(uid);
          else this.onlineUids.delete(uid);
        }
        this.updateOnlineMembers();
      }));
  }

  private updateOnlineMembers(): void {
    this.onlineCountBySolutionId.clear();
    this.onlineMembersBySolutionId.clear();
    this.solutionMemberUids.forEach((uids, key) => {
      const members = uids.filter(uid => this.onlineUids.has(uid))
        .map(uid => this.memberByUid.get(uid))
        .filter((member): member is SolutionMember => !!member);
      this.onlineCountBySolutionId.set(key, members.length);
      this.onlineMembersBySolutionId.set(key, members);
    });
  }

  private solutionMemberEmails(solution: Solution): string[] {
    const emails = new Set<string>();
    const addEmail = (value: any) => {
      const email = this.normalizeEmail(value?.name || value?.email || value);
      if (email) emails.add(email);
    };

    const participants = solution.participants;
    if (Array.isArray(participants)) {
      participants.forEach(addEmail);
    } else if (participants && typeof participants === 'object') {
      Object.values(participants).forEach(addEmail);
    }
    (solution.participantsHolder || []).forEach(addEmail);
    addEmail(solutionOwnerIdentity(solution)?.authorEmail);

    return Array.from(emails);
  }

  private async resolveMembersByEmail(emails: string[]): Promise<void> {
    const currentEmail = this.normalizeEmail(this.auth.currentUser?.email || '');
    const currentUid = this.auth.currentUser?.uid || this.auth.currentAuthUid || '';
    const unresolved = emails.filter((email) => {
      const normalizedEmail = this.normalizeEmail(email);
      if (!normalizedEmail || this.memberByEmail.has(normalizedEmail)) {
        return false;
      }
      if (normalizedEmail === currentEmail && currentUid) {
        this.memberByEmail.set(normalizedEmail, {
          email: normalizedEmail,
          displayName:
            [this.auth.currentUser?.firstName, this.auth.currentUser?.lastName]
              .filter(Boolean)
              .join(' ')
              .trim() || normalizedEmail,
          uid: currentUid,
          lastActiveAt: new Date().toISOString(),
        });
        return false;
      }
      return true;
    });
    if (!unresolved.length) return;

    try {
      const users = await this.auth.getUsersByEmailsOnce(unresolved);
      const usersByEmail = new Map<string, User>();
      users.forEach((user) => {
        const email = this.normalizeEmail(user.emailLower || user.email || '');
        if (email) usersByEmail.set(email, user);
      });
      unresolved.forEach((email) => {
        const normalizedEmail = this.normalizeEmail(email);
        const user = usersByEmail.get(normalizedEmail);
        this.memberByEmail.set(
          normalizedEmail,
          user?.uid
            ? {
                email: normalizedEmail,
                displayName:
                  [user.firstName, user.lastName]
                    .filter(Boolean)
                    .join(' ')
                    .trim() ||
                  user.email ||
                  normalizedEmail,
                uid: user.uid,
                lastActiveAt: user.lastActiveAt,
              }
            : null
        );
      });
    } catch {
      unresolved.forEach((email) => {
        this.memberByEmail.set(this.normalizeEmail(email), null);
      });
    }
  }

  private memberFromSolutionAuthor(solution: Solution): SolutionMember | null {
    const owner = solutionOwnerIdentity(solution);
    if (!owner?.authorAccountId) return null;
    return {
      email: this.normalizeEmail(owner.authorEmail),
      displayName: owner.authorName || owner.authorEmail || 'Solution owner',
      uid: owner.authorAccountId,
    };
  }

  private solutionKey(solution: Solution): string {
    return solution.solutionId || solution.title || '';
  }

  private normalizeEmail(value: any): string {
    return String(value || '').trim().toLowerCase();
  }

  private containsTimeInformation(raw: string, date: Date): boolean {
    if (/(\d{1,2}:\d{2})/.test(raw) || raw.includes('T')) {
      return true;
    }
    if (raw.split('-').length >= 5) {
      return true;
    }
    return (
      date.getHours() !== 0 ||
      date.getMinutes() !== 0 ||
      date.getSeconds() !== 0
    );
  }

  private composeDate(date: Date, includeTime: boolean): string {
    const datePart = this.dateFormatter.format(date);
    if (!includeTime) {
      return datePart;
    }
    return `${datePart} · ${this.timeFormatter.format(date)}`;
  }
}
