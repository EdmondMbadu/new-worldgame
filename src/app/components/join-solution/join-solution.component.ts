import { Component, ElementRef, ViewChild, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Subscription,
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  of,
  shareReplay,
  startWith,
  switchMap,
  timeout,
} from 'rxjs';
import { Solution, JoinRequest, SolutionRecruitmentProfile } from 'src/app/models/solution';
import { User } from '../../models/user';
import { SolutionService } from 'src/app/services/solution.service';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { invitationCover } from '../../utils/invitation-cover';
import { isSolutionOwner } from 'src/app/utils/solution-ownership';

type ReqStatus = 'unavailable' | 'checking' | 'none' | 'pending' | 'cancelled' | 'approved' | 'rejected';

@Component({
  selector: 'app-join-solution',
  templateUrl: './join-solution.component.html',
  styleUrl: './join-solution.component.css',
  standalone: false,
})
export class JoinSolutionComponent implements OnInit, OnDestroy {
  solution: Solution = {};
  loading = true;
  loadFailed = false;
  requestsFailed = false;
  cover = invitationCover({});

  get requestUnavailable() {
    return this.myRequestStatus === 'unavailable' || this.myRequestStatus === 'checking';
  }

  // join state
  joining = false; // submitting request/cancel
  alreadyMember = false; // is in participants
  myRequestStatus: ReqStatus = 'none';

  acceptingId: string | null = null;
  decliningId: string | null = null;

  // owner view of requests
  pendingRequests$ = of<JoinRequest[]>([]);
  isOwner = false;

  // modal
  showRequestModal = false;
  @ViewChild('requestDialog') requestDialog?: ElementRef<HTMLDialogElement>;
  actionFailed = false;
  requestMessage = '';
  maxLen = 280;

  private sub?: Subscription;
  id!: string;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private solutionService: SolutionService,
    public auth: AuthService,
    public data: DataService,
  ) {}

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id')!;

    this.load();
  }

  load() {
    this.sub?.unsubscribe();
    this.loading = true;
    this.loadFailed = false;
    this.requestsFailed = false;
    const solution$ = this.solutionService.getSolution(this.id).pipe(
      timeout({ first: 15000 }),
      catchError(() => of(undefined)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    // A denied or slow request lookup must not hide an otherwise readable invitation.
    const user$ = this.auth.user$.pipe(distinctUntilChanged((a, b) => a?.uid === b?.uid));
    const status$ = combineLatest([solution$, user$]).pipe(
      map(([solution, user]) =>
        user?.uid &&
        solution &&
        !isSolutionOwner(solution, user) &&
        !this.isUserInParticipants(solution.participants, user.email)
          ? user.uid
          : null,
      ),
      distinctUntilChanged(),
      switchMap((uid) =>
        uid
          ? this.solutionService.getJoinRequestForUser(this.id, uid).pipe(
              timeout({ first: 10000 }),
              map((request): ReqStatus => request?.status ?? 'none'),
              startWith('checking' as const),
              catchError(() => of('unavailable' as const)),
            )
          : of('none' as const),
      ),
      timeout({ first: 10000 }),
      catchError(() => of('unavailable' as const)),
    );
    this.sub = combineLatest([solution$, status$]).subscribe(([solution, status]) => {
      this.loading = false;
      this.loadFailed = !solution;
      if (!solution) return;
      this.solution = solution;
      this.cover = invitationCover(solution);
      this.isOwner = this.isOwnerOf(solution);
      this.alreadyMember = this.isUserInParticipants(solution.participants, this.auth.currentUser?.email);
      this.myRequestStatus = status;
      if (!this.canRequest && !this.joining) this.closeRequestModal();
    });

    this.pendingRequests$ = combineLatest([solution$, user$]).pipe(
      map(([solution, user]) => isSolutionOwner(solution, user)),
      distinctUntilChanged(),
      switchMap((owner) =>
        owner
          ? this.solutionService.listPendingJoinRequests(this.id).pipe(timeout({ first: 10000 }))
          : of([]),
      ),
      catchError(() => {
        this.requestsFailed = true;
        return of([]);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  // ----- Actions -----
  openRequestModal() {
    if (!this.canRequest) return;
    if (!this.ensureAuthenticated()) return;
    this.actionFailed = false;
    this.showRequestModal = true;
    this.requestDialog?.nativeElement.showModal();
  }
  closeRequestModal() {
    this.showRequestModal = false;
    this.requestDialog?.nativeElement.close();
  }

  async sendJoinRequest() {
    if (this.joining || !this.canRequest || this.requestMessage.length > this.maxLen) return;
    if (!this.ensureAuthenticated()) return;
    this.actionFailed = false;
    this.joining = true;
    try {
      const user = this.auth.currentUser;
      if (!user?.uid) {
        throw new Error('Missing user information');
      }
      await this.solutionService.requestToJoin(
        this.id,
        {
          uid: user.uid,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
        },
        this.requestMessage || '',
      );
      this.myRequestStatus = 'pending';
      this.closeRequestModal();
      this.requestMessage = '';
    } catch {
      this.actionFailed = true;
    } finally {
      this.joining = false;
    }
  }

  async cancelMyRequest() {
    if (this.joining || this.myRequestStatus !== 'pending') return;
    if (!this.ensureAuthenticated()) return;
    this.actionFailed = false;
    this.joining = true;
    try {
      const user = this.auth.currentUser;
      if (!user?.uid) {
        throw new Error('Missing user information');
      }
      await this.solutionService.cancelJoinRequest(this.id, user.uid);
      this.myRequestStatus = 'cancelled';
    } catch {
      this.actionFailed = true;
    } finally {
      this.joining = false;
    }
  }

  // ----- Helpers -----
  get designersCount(): number {
    const p = this.solution?.participants;
    if (!p) return this.designersList.length;
    return Array.isArray(p) ? p.length : Object.keys(p).length;
  }

  get designersList(): User[] {
    const members = (this.solution as Solution & { teamMembers?: User[] }).teamMembers;
    return Array.isArray(members) ? members : [];
  }
  get recruitmentProfile(): SolutionRecruitmentProfile {
    return this.solution.recruitmentProfile || {};
  }
  get closed() {
    return !!this.solution.broadcastStatus && this.solution.broadcastStatus !== 'active';
  }
  get canRequest() {
    return (
      !this.loading &&
      !this.loadFailed &&
      !this.closed &&
      !this.isOwner &&
      !this.alreadyMember &&
      !this.requestUnavailable &&
      !['pending', 'approved'].includes(this.myRequestStatus)
    );
  }

  // Some older invitations store free-form dates such as “TBD”.
  readonly calendarDate = /^\d{4}-\d{2}-\d{2}$/;

  readonly briefFields = [
    'scopeOfWork',
    'finalProduct',
    'skills',
    'perspectives',
    'interests',
    'knowledge',
    'additionalNotes',
  ] as const;

  formatRequesterLabel(request: JoinRequest): string {
    if (!request) return 'A designer';
    const parts = [request.firstName, request.lastName]
      .map((p) => (p || '').trim())
      .filter((p: string) => p.length > 0);
    if (parts.length) {
      return parts.join(' ');
    }
    return (request.email || '').toString();
  }

  private ensureAuthenticated(): boolean {
    const user = this.auth?.currentUser;
    if (user?.uid) {
      return true;
    }
    this.auth?.setRedirectUrl?.(this.router.url);
    this.router.navigate(['/login']);
    return false;
  }

  private isOwnerOf(s: any): boolean {
    return isSolutionOwner(s, this.auth?.currentUser);
  }

  private isUserInParticipants(participants: any, email?: string | null): boolean {
    if (!participants || !email) return false;
    const target = email.trim().toLowerCase();
    const entries = Array.isArray(participants)
      ? participants
      : [...Object.keys(participants), ...Object.values(participants)];
    return entries.some(
      (p: any) =>
        String(p?.name || p?.email || p)
          .trim()
          .toLowerCase() === target,
    );
  }

  async accept(r: JoinRequest) {
    this.actionFailed = false;
    if (!this.isOwner || this.acceptingId || this.decliningId || !r?.uid || !r?.email) return;
    this.acceptingId = r.uid;
    try {
      await this.solutionService.approveJoinRequest(this.id, {
        uid: r.uid,
        email: r.email,
        firstName: r.firstName,
        lastName: r.lastName,
      });
    } catch {
      this.actionFailed = true;
    } finally {
      this.acceptingId = null;
    }
  }

  async decline(r: JoinRequest) {
    this.actionFailed = false;
    if (!this.isOwner || this.acceptingId || this.decliningId || !r?.uid) return;
    this.decliningId = r.uid;
    try {
      await this.solutionService.declineJoinRequest(this.id, r.uid);
    } catch {
      this.actionFailed = true;
    } finally {
      this.decliningId = null;
    }
  }
}
