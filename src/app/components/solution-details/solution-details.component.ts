import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavbarModule } from 'src/app/shared/navbar.module';
import { Component, ChangeDetectorRef, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription, firstValueFrom, take, timeout } from 'rxjs';
import { Admin, Solution } from 'src/app/models/solution';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { PresenceService } from 'src/app/services/presence.service';
import { SolutionService } from 'src/app/services/solution.service';
import {
  isPlatformAdminUser,
  isSolutionAdmin,
  isSolutionOwner,
  normalizeSolutionEmail,
  solutionCreatorIdentity,
  solutionOwnerIdentity,
} from 'src/app/utils/solution-ownership';

/** Full SDG titles in the order 1 → 17.
 *  ⚠  Keep the exact spelling & double-space after the number,
 *     because your data service uses those as keys. */
const SDG_TITLES: string[] = [
  'No Poverty',
  'Zero Hunger',
  'Good Health And Well Being',
  'Quality Education',
  'Gender Equality',
  'Clean Water And Sanitation',
  'Affordable And Clean Energy',
  'Decent Work And Economic Growth',
  'Industry Innovation And Infrastructure',
  'Reduced Inequalities',
  'Sustainable Cities And Communities',
  'Responsible Consumption And Production',
  'Climate Action',
  'Life Below Water',
  'Life And Land',
  'Peace, Justice And Strong Institutions',
  'Partnership For The Goals',
];

/** Builds the exact key used in sdgsPaths, e.g. 1 → "SDG1   No Poverty" */
function toSdgKey(n: number): string {
  return `SDG${n}   ${SDG_TITLES[n - 1]}`;
}

type InviteRole = 'designer' | 'evaluator' | 'admin';

type Panel = 'title' | 'description' | 'addGoal' | 'removeGoal' | 'invite' | 'remove' | 'transfer' | 'leave' | 'delete' | 'profile';

@Component({
    selector: 'app-solution-details',
    templateUrl: './solution-details.component.html',
    styleUrl: './solution-details.component.css',
    standalone: true,
    imports: [CommonModule, FormsModule, NavbarModule, RouterModule]
})
export class SolutionDetailsComponent implements OnInit, OnDestroy {
  constructor(
    private changeDetector: ChangeDetectorRef,
    public auth: AuthService,
    private activatedRoute: ActivatedRoute,
    private solution: SolutionService,
    public data: DataService,
    private router: Router,
    private fns: AngularFireFunctions,
    private presence: PresenceService
  ) {}

  copied = false;
  isDeletingSolution = false;
  isLeavingSolution = false;
  workspaceAccessError = '';

  async copySolutionId(id?: string) {
    if (!id) return;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(id);
      } else {
        // Fallback for older browsers
        const ta = document.createElement('textarea');
        ta.value = id;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      this.copied = true;
      setTimeout(() => (this.copied = false), 1500);
    } catch {
      // small retry fallback if needed
      this.copied = false;
    }
  }

  currentSolution: Solution = {};
  id = '';
  loading = true;
  loadFailed = false;
  failedImage = '';
  rosterLoading = true;
  rosterError = false;
  roster: Record<InviteRole, User[]> = { designer: [], evaluator: [], admin: [] };
  readonly roles = [
    { key: 'designer', label: 'Designers' },
    { key: 'evaluator', label: 'Evaluators' },
    { key: 'admin', label: 'Admins' },
  ] as const;
  expanded: Record<InviteRole, boolean> = { designer: false, evaluator: false, admin: false };
  teamCount = 0;
  onlineUids = new Set<string>();
  private rosterKey = '';
  private generation = 0;
  private profiles: User[] = [];
  private presenceSub?: Subscription;
  private solutionSub?: Subscription;
  private searchSub?: Subscription;

  @ViewChild('modal') modal!: ElementRef<HTMLDialogElement>;
  panel: Panel | null = null;
  draft = '';
  saving = false;
  focusedMember?: User;
  removeCandidate?: User;
  removeQuery = '';
  goals: { key: string; label: string; number: string; image: string; link: string }[] = [];
  transferOwnerQuery = '';
  transferOwnerResults: User[] = [];
  selectedTransferOwner: User | null = null;
  keepPreviousOwnerAsAdmin = true;
  isTransferringOwnership = false;
  ownershipTransferError = '';
  ownershipTransferMessage = '';

  // Invite modal state (designers/evaluators/admins)
  inviteRole: InviteRole = 'designer';
  inviteInput = '';
  private transferCandidates: User[] = [];
  filteredUsers: User[] = [];
  showUserSuggestions = false;
  selectedUser: User | null = null;
  private inviteSearchTimeout?: ReturnType<typeof setTimeout>;
  isSearchingUsers = false;
  invitedParticipants: Array<{
    email: string;
    name?: string;
    status: 'success' | 'error';
  }> = [];
  pendingParticipants: Array<{
    email: string;
    name: string;
    user?: User;
  }> = [];
  isAddingParticipant = false;


  ngOnInit(): void {
    this.id = this.activatedRoute.snapshot.paramMap.get('id') || '';
    this.loadSolution();
  }

  loadSolution(): void {
    this.solutionSub?.unsubscribe();
    this.loading = true;
    this.loadFailed = false;
    this.solutionSub = this.solution.getSolution(this.id).pipe(timeout({ first: 15000 })).subscribe({
      next: solution => {
        this.loading = false;
        this.loadFailed = !solution;
        if (!solution) return;
        this.currentSolution = solution;
        this.goals = (solution.sdgs || []).filter(key => key && key !== 'None').map(key => {
          const number = key.match(/^SDG\s*(\d+)/i)?.[1] || '';
          const canonical = number ? toSdgKey(Number(number)) : key;
          return {
            key, number, label: key.replace(/^SDG\s*\d+\s*/i, '') || SDG_TITLES[Number(number) - 1],
            image: this.data.sdgsPaths[key] || this.data.sdgsPaths[canonical],
            link: this.data.sdgsPaths[key + '-link'] || this.data.sdgsPaths[canonical + '-link'],
          };
        });
        void this.loadRoster();
      },
      error: () => { this.loading = false; this.loadFailed = true; },
    });
  }

  ngOnDestroy(): void {
    this.generation++;
    this.solutionSub?.unsubscribe();
    this.presenceSub?.unsubscribe();
    this.cancelSearch();
  }

  // Discussion updates also emit solution snapshots. Only resolve a changed roster.
  async loadRoster(force = false): Promise<void> {
    const designers = this.getParticipantEmails();
    const evaluators = (this.currentSolution.evaluators || [])
      .filter(e => e.evaluated !== 'true' && !!e.name).map(e => e.name!);
    const admins = this.solutionAdminsForDisplay(this.currentSolution.chosenAdmins || []);
    const owner = solutionOwnerIdentity(this.currentSolution);
    const key = JSON.stringify([designers, evaluators, admins, owner]);
    if (!force && key === this.rosterKey) return;
    this.rosterKey = key;
    this.removeCandidate = undefined;
    const generation = ++this.generation;
    this.rosterLoading = true;
    this.rosterError = false;
    const emails = [...designers, ...evaluators, ...admins.map(a => a.authorEmail), owner?.authorEmail || ''];
    const unique = new Set(emails.map(normalizeSolutionEmail).filter(Boolean));
    const me = this.auth.currentUser;
    const ownEmail = normalizeSolutionEmail(me.email);
    const missing = emails.filter(email => email && normalizeSolutionEmail(email) !== ownEmail);
    const profiles = new Map<string, User>();
    if (unique.has(ownEmail)) profiles.set(ownEmail, me);
    try {
      const users = missing.length ? await this.auth.getUsersByEmailsOnce(missing) : [];
      for (const user of users) {
        const email = normalizeSolutionEmail(user.emailLower || user.email);
        if (unique.has(email)) profiles.set(email, user);
      }
    } catch {
      if (generation === this.generation) this.rosterError = true;
    }
    if (generation !== this.generation) return;
    this.profiles = Array.from(profiles.values());
    const people = (list: string[]) => Array.from(new Set(list.map(normalizeSolutionEmail)))
      .filter(Boolean).map(email => profiles.get(email) || { email });
    this.roster = {
      designer: people(designers),
      evaluator: people(evaluators),
      admin: admins.map(a => profiles.get(normalizeSolutionEmail(a.authorEmail)) || {
        uid: a.authorAccountId, email: a.authorEmail, firstName: a.authorName, profilePicture: a.authorProfilePicture,
      }),
    };
    const lastActive = new Map<string, string | undefined>();
    for (const person of [...this.profiles, ...this.roster.admin]) {
      if (person.uid) lastActive.set(person.uid, person.lastActiveAt);
    }
    if (owner?.authorAccountId && !lastActive.has(owner.authorAccountId)) lastActive.set(owner.authorAccountId, undefined);
    // Count each identity once, including invitations without a matching profile.
    const team = new Set([...unique].map(email => profiles.get(email)?.uid || email));
    for (const account of [...admins, owner]) {
      if (!account?.authorAccountId) continue;
      team.delete(normalizeSolutionEmail(account.authorEmail));
      team.add(account.authorAccountId);
    }
    this.teamCount = team.size;
    this.rosterLoading = false;
    this.changeDetector.markForCheck();
    this.presenceSub?.unsubscribe();
    this.onlineUids = new Set();
    this.presenceSub = this.presence.watchOnlineUids$([...lastActive.keys()], lastActive)
      .subscribe(online => {
        this.onlineUids = online;
        this.changeDetector.markForCheck();
      });
  }

  nameOf(user: User): string {
    return [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
      (this.isAdminOfSolution && user.email ? user.email : 'Team member');
  }

  isUserOnline(user: User): boolean {
    return !!user.uid && this.onlineUids.has(user.uid);
  }

  get busy(): boolean {
    return this.saving || this.isTransferringOwnership || this.isLeavingSolution ||
      this.isDeletingSolution || this.isAddingParticipant;
  }

  openPanel(panel: Panel, role: InviteRole = 'designer', person?: User): void {
    if (this.busy || this.loadFailed) return;
    if (panel === 'leave' && !this.canLeaveSolution) return;
    if (panel === 'transfer' && !this.canTransferOwnership) return;
    if (panel !== 'profile' && panel !== 'leave' && !this.isAdminOfSolution) return;
    this.workspaceAccessError = '';
    this.inviteRole = role;
    this.focusedMember = person;
    this.removeCandidate = undefined;
    this.removeQuery = '';
    this.draft = panel === 'title' ? this.currentSolution.title || '' :
      panel === 'description' ? this.currentSolution.description || '' : '';
    if (panel === 'invite') this.resetInviteState();
    if (panel === 'transfer') this.openTransferOwnershipModal();
    this.panel = panel;
    this.changeDetector.detectChanges();
    this.modal.nativeElement.showModal();
  }

  closePanel(): void {
    if (this.busy) return;
    this.cancelSearch();
    this.modal.nativeElement.close();
    this.panel = null;
  }

  get candidates(): User[] {
    const query = normalizeSolutionEmail(this.removeQuery);
    return this.roster[this.inviteRole].filter(user =>
      normalizeSolutionEmail(this.nameOf(user) + ' ' + user.email).includes(query)
    );
  }

  async saveChanges(): Promise<void> {
    if (!this.isAdminOfSolution || this.busy || this.loadFailed) return;
    const id = this.currentSolution.solutionId || this.id;
    this.saving = true;
    this.workspaceAccessError = '';
    try {
      switch (this.panel) {
        case 'title':
          if (!this.draft.trim()) return;
          await this.solution.updateSolutionTitle(id, this.draft.trim());
          break;
        case 'description':
          await this.solution.updateSolutionReadMe(id, this.draft);
          break;
        case 'addGoal':
        case 'removeGoal': {
          if (!this.draft) return;
          const goals = this.currentSolution.sdgs || [];
          if (this.panel === 'addGoal' && !this.availableSdgs.includes(this.draft)) return;
          await this.solution.updateSolutionField(id, 'sdgs', this.panel === 'addGoal'
            ? [...goals.filter(key => key !== 'None'), this.draft] : goals.filter(key => key !== this.draft));
          break;
        }
        case 'remove': {
          if (!this.removeCandidate || !this.roster[this.inviteRole].includes(this.removeCandidate)) return;
          const email = normalizeSolutionEmail(this.removeCandidate.email);
          if (!email) return;
          if (this.inviteRole === 'designer') {
            await this.solution.addParticipantsToSolution(
              this.getParticipantsArray().filter(p => normalizeSolutionEmail(p.name) !== email), id);
          } else if (this.inviteRole === 'evaluator') {
            await this.solution.addEvaluatorsToSolution(
              (this.currentSolution.evaluators || []).filter(e => normalizeSolutionEmail(e.name) !== email), id);
          } else {
            const admins = this.currentSolution.chosenAdmins || [];
            const target = this.solutionAdminsForDisplay(admins).find(a => normalizeSolutionEmail(a.authorEmail) === email);
            if (!target) return;
            await this.solution.updateSolutionField(id, 'chosenAdmins', admins.filter(a => a !== target));
          }
          break;
        }
        default: return;
      }
    } catch {
      this.workspaceAccessError = 'Couldn’t save your changes. Please try again.';
      return;
    } finally {
      this.saving = false;
    }
    this.closePanel();
  }

  get availableSdgs(): string[] {
    return SDG_TITLES.map((_, i) => toSdgKey(i + 1)).filter((_, i) =>
      !this.goals.some(goal => Number(goal.number) === i + 1));
  }

  private resetInviteState() {
    this.cancelSearch();
    this.inviteInput = '';
    this.filteredUsers = [];
    this.showUserSuggestions = false;
    this.selectedUser = null;
    this.invitedParticipants = [];
    this.pendingParticipants = [];
    this.isAddingParticipant = false;
    this.isSearchingUsers = false;
  }

  get inviteRoleSingular(): string {
    return this.inviteRole[0].toUpperCase() + this.inviteRole.slice(1);
  }

  get allowTypedEmail(): boolean {
    return this.inviteRole !== 'admin';
  }

  get canAddInvitee(): boolean {
    return (
      !!this.inviteInput &&
      (!!this.selectedUser ||
        (this.allowTypedEmail && this.data.isValidEmail(this.inviteInput)))
    );
  }

  private cancelSearch(): void {
    clearTimeout(this.inviteSearchTimeout);
    this.searchSub?.unsubscribe();
    this.isSearchingUsers = false;
  }

  onInviteInputChange(): void {
    this.selectedUser = null;
    this.searchDirectory(this.inviteInput, false);
  }

  private searchDirectory(value: string, transfer: boolean): void {
    this.cancelSearch();
    this.workspaceAccessError = '';
    const term = normalizeSolutionEmail(value);
    const apply = (users: User[]) => {
      if (transfer) {
        this.transferCandidates = users;
        this.refreshTransferOwnerResults();
      } else {
        this.filteredUsers = term ? users.filter(user =>
          normalizeSolutionEmail(this.nameOf(user) + ' ' + user.email).includes(term)
        ).slice(0, 12) : [];
        this.selectedUser = this.filteredUsers.find(user => normalizeSolutionEmail(user.email) === term) || null;
        this.showUserSuggestions = this.filteredUsers.length > 0;
      }
    };
    apply(this.profiles);
    if (!term) return;
    this.isSearchingUsers = true;
    this.inviteSearchTimeout = setTimeout(() => {
      this.searchSub = this.auth.searchUsers(term, 15).pipe(take(1)).subscribe({
        next: results => {
          const users = new Map([...this.profiles, ...results].map(user => [normalizeSolutionEmail(user.email), user]));
          apply([...users.values()]);
          this.isSearchingUsers = false;
        },
        error: () => {
          this.workspaceAccessError = 'Couldn’t search the directory. Please try again.';
          this.isSearchingUsers = false;
        },
      });
    }, 250);
  }

  selectUser(user: User) {
    this.cancelSearch();
    this.inviteInput = user.email || '';
    this.selectedUser = user;
    this.showUserSuggestions = false;
  }

  addEmailToPending() {
    if (!this.canAddInvitee) return;

    let email = '';
    let name = '';
    let user: User | undefined;

    if (this.selectedUser) {
      email = this.selectedUser.email || '';
      name = this.nameOf(this.selectedUser);
      user = this.selectedUser;
    } else if (this.data.isValidEmail(this.inviteInput)) {
      email = this.inviteInput;
      name = email;
    }

    if (!email) return;

    const alreadyPending = this.pendingParticipants.some(
      (p) => p.email.toLowerCase() === email.toLowerCase()
    );

    if (!alreadyPending) {
      this.pendingParticipants.push({
        email: email,
        name: name,
        user: user,
      });
    }

    this.cancelSearch();
    this.inviteInput = '';
    this.selectedUser = null;
    this.showUserSuggestions = false;
  }

  removePendingParticipant(email: string) {
    this.pendingParticipants = this.pendingParticipants.filter(
      (p) => p.email.toLowerCase() !== email.toLowerCase()
    );
  }

  async addAllPendingInvitees() {
    if (!this.isAdminOfSolution || this.loadFailed || !this.pendingParticipants.length || this.isAddingParticipant) {
      return;
    }

    this.isAddingParticipant = true;
    const inviteesToAdd = [...this.pendingParticipants];
    this.pendingParticipants = [];

    for (const invitee of inviteesToAdd) {
      await this.addInvitee(invitee);
    }

    this.isAddingParticipant = false;
  }

  async addInviteeNow() {
    if (!this.isAdminOfSolution || this.loadFailed || !this.canAddInvitee || this.isAddingParticipant) return;

    this.isAddingParticipant = true;
    const invitee: { email: string; name: string; user?: User } = {
      email: '',
      name: '',
    };

    if (this.selectedUser) {
      invitee.email = this.selectedUser.email || '';
      invitee.name = this.nameOf(this.selectedUser);
      invitee.user = this.selectedUser;
    } else {
      invitee.email = this.inviteInput;
      invitee.name = this.inviteInput;
    }

    this.cancelSearch();
    this.inviteInput = '';
    this.selectedUser = null;
    this.showUserSuggestions = false;

    await this.addInvitee(invitee);
    this.isAddingParticipant = false;
  }

  private async addInvitee(invitee: {
    email: string;
    name: string;
    user?: User;
  }) {
    try {
      let ok = false;
      if (this.inviteRole === 'designer') {
        ok = await this.addParticipantEmail(invitee.email);
      } else if (this.inviteRole === 'evaluator') {
        ok = await this.addEvaluatorEmail(invitee.email);
      } else {
        ok = await this.addAdminEmail(invitee.email, invitee.user);
      }

      this.pushInviteStatus(invitee.email, invitee.name, ok ? 'success' : 'error');
    } catch (error) {
      console.error('Invite failed:', error);
      this.pushInviteStatus(invitee.email, invitee.name, 'error');
    }
  }

  private pushInviteStatus(
    email: string,
    name: string,
    status: 'success' | 'error'
  ) {
    this.invitedParticipants.push({ email, name, status });
  }

  private participantExists(email: string): boolean {
    return this.getParticipantEmails().some(
      (existing) => existing.toLowerCase() === email.toLowerCase()
    );
  }

  private evaluatorExists(email: string): boolean {
    const evaluators = this.currentSolution.evaluators ?? [];
    return evaluators.some((evaluator: any) => {
      const value = evaluator?.name || '';
      return String(value).toLowerCase() === email.toLowerCase();
    });
  }

  private adminExists(email: string, uid?: string): boolean {
    const admins = this.currentSolution.chosenAdmins ?? [];
    return admins.some(
      (admin) =>
        admin.authorEmail?.toLowerCase() === email.toLowerCase() ||
        (!!uid && admin.authorAccountId === uid)
    );
  }

  private getParticipantsArray(): Array<{ name: string }> {
    const participants = this.currentSolution.participants;
    if (!participants) return [];

    const values = Array.isArray(participants)
      ? participants
      : typeof participants === 'object'
        ? Object.values(participants)
        : [];

    const seenEmails = new Set<string>();

    return values
      .map((value) => {
        if (!value) return null;
        if (typeof value === 'string') return { name: value.trim() };
        if (typeof value === 'object') {
          const fallback =
            (value as any).name ?? (value as any).email ?? Object.values(value)[0];
          if (typeof fallback === 'string') return { name: fallback.trim() };
        }
        return null;
      })
      .filter((value): value is { name: string } => !!value?.name)
      .filter((value) => {
        const key = this.normalizeEmail(value.name);
        if (!key || seenEmails.has(key)) {
          return false;
        }
        seenEmails.add(key);
        return true;
      });
  }

  private solutionMemberEmails(): string[] {
    const emails = new Set<string>();
    const addEmail = (value: any) => {
      const email = this.normalizeEmail(value?.name || value?.email || value);
      if (email) emails.add(email);
    };

    this.getParticipantsArray().forEach(addEmail);
    (this.currentSolution.evaluators || []).forEach(addEmail);
    (this.currentSolution.evaluatorsHolder || []).forEach(addEmail);
    (this.currentSolution.participantsHolder || []).forEach(addEmail);
    (this.currentSolution.chosenAdmins || []).forEach((admin) =>
      addEmail(admin.authorEmail)
    );
    addEmail(solutionOwnerIdentity(this.currentSolution)?.authorEmail);

    return Array.from(emails);
  }

  private normalizeEmail(value: any): string {
    return normalizeSolutionEmail(value);
  }

  private getParticipantEmails(): string[] {
    return this.getParticipantsArray()
      .map((participant) => participant?.name || '')
      .filter((value) => value.length > 0);
  }

  private isCurrentUserParticipant(): boolean {
    const currentEmail = this.normalizeEmail(this.auth.currentUser?.email);
    if (!currentEmail) return false;
    return this.solutionMemberEmails().includes(currentEmail);
  }

  private normalizeParticipantEntries(value: any): Array<{ name: string }> {
    if (!value) return [];

    const values = Array.isArray(value)
      ? value
      : typeof value === 'object'
        ? Object.values(value)
        : [value];
    const seenEmails = new Set<string>();

    return values
      .map((entry) => {
        const email = this.normalizeEmail(
          (entry as any)?.name || (entry as any)?.email || entry
        );
        return email ? { name: email } : null;
      })
      .filter((entry): entry is { name: string } => !!entry)
      .filter((entry) => {
        if (seenEmails.has(entry.name)) return false;
        seenEmails.add(entry.name);
        return true;
      });
  }

  private async addParticipantEmail(email: string): Promise<boolean> {
    if (!this.data.isValidEmail(email) || this.participantExists(email)) {
      return false;
    }

    const participants = this.getParticipantsArray();
    participants.push({ name: email });

    try {
      await this.solution.addParticipantsToSolution(
        participants,
        this.currentSolution.solutionId!
      );
      this.currentSolution.participants = participants as any;
      void this.loadRoster();
      await this.sendEmailToParticipant(email, 'designer');
      return true;
    } catch (error) {
      console.error('Error adding participant:', error);
      return false;
    }
  }

  private async addEvaluatorEmail(email: string): Promise<boolean> {
    if (!this.data.isValidEmail(email) || this.evaluatorExists(email)) {
      return false;
    }

    const evaluators = [...(this.currentSolution.evaluators ?? [])];
    evaluators.push({ name: email });

    try {
      await this.solution.addEvaluatorsToSolution(
        evaluators,
        this.currentSolution.solutionId!
      );
      this.currentSolution.evaluators = evaluators;
      void this.loadRoster();
      await this.sendEmailToParticipant(email, 'evaluator');
      return true;
    } catch (error) {
      console.error('Error adding evaluator:', error);
      return false;
    }
  }

  private async addAdminEmail(
    email: string,
    user?: User
  ): Promise<boolean> {
    if (!this.data.isValidEmail(email)) return false;

    let adminUser = user;
    if (!adminUser) {
      const users = await firstValueFrom(this.auth.getUserFromEmail(email));
      adminUser = users?.[0];
    }

    if (!adminUser || !adminUser.uid || !adminUser.email) {
      return false;
    }

    if (this.adminExists(adminUser.email, adminUser.uid)) {
      return false;
    }

    const newAdmin: Admin = {
      authorAccountId: adminUser.uid,
      authorName: `${adminUser.firstName || ''} ${adminUser.lastName || ''}`.trim(),
      authorEmail: adminUser.email,
      authorProfilePicture: adminUser.profilePicture,
    };

    const updated: Admin[] = [
      ...(this.currentSolution.chosenAdmins ?? []),
      newAdmin,
    ];

    try {
      await this.solution.updateSolutionField(
        this.currentSolution.solutionId!,
        'chosenAdmins',
        updated
      );
      this.currentSolution.chosenAdmins = updated;
      void this.loadRoster();
      await this.sendEmailToParticipant(adminUser.email, 'admin');
      return true;
    } catch (error) {
      console.error('Error adding admin:', error);
      return false;
    }
  }

  getInitials(
    firstName?: string,
    lastName?: string,
    email?: string,
    fullName?: string
  ): string {
    const fn = (firstName || '').trim();
    const ln = (lastName || '').trim();
    let primary = fn ? fn[0] : '';
    let secondary = ln ? ln[0] : '';

    if (!primary && !secondary && fullName) {
      const parts = fullName.trim().split(/\s+/);
      primary = parts[0]?.[0] || '';
      secondary = parts.length > 1 ? parts[parts.length - 1]?.[0] || '' : '';
    }

    if (primary || secondary) {
      if (!secondary) {
        if (fn.length > 1) secondary = fn[1];
        else if (ln.length > 1) secondary = ln[1];
      }
      return (primary + secondary).toUpperCase();
    }

    const local = (email || '').trim().split('@')[0] || '';
    if (local.length >= 2) return (local[0] + local[1]).toUpperCase();
    if (local.length === 1) return local[0].toUpperCase();
    return '?';
  }
  get isAdminOfSolution(): boolean {
    return isSolutionAdmin(this.currentSolution, this.auth.currentUser);
  }

  get isCurrentUserOwner(): boolean {
    return isSolutionOwner(this.currentSolution, this.auth.currentUser);
  }

  get canViewCreatorManagement(): boolean {
    return this.isAdminOfSolution;
  }

  get canTransferOwnership(): boolean {
    return (
      this.isCurrentUserOwner ||
      isPlatformAdminUser(this.auth.currentUser)
    );
  }

  get displayedOwner(): Admin | null {
    const owner = solutionOwnerIdentity(this.currentSolution);
    if (!owner) return null;

    const user = this.profiles.find(
      (candidate) =>
        candidate.uid === owner.authorAccountId ||
        this.normalizeEmail(candidate.email) === owner.authorEmail
    );
    return {
      ...owner,
      authorName:
        `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
        owner.authorName,
      authorProfilePicture:
        user?.profilePicture || owner.authorProfilePicture,
    };
  }

  get displayedCreator(): Admin | null {
    return solutionCreatorIdentity(this.currentSolution);
  }

  get ownerAndCreatorDiffer(): boolean {
    const owner = this.displayedOwner;
    const creator = this.displayedCreator;
    if (!owner || !creator) return false;
    return (
      owner.authorAccountId !== creator.authorAccountId ||
      owner.authorEmail !== creator.authorEmail
    );
  }

  private solutionAdminsForDisplay(admins: Admin[]): Admin[] {
    const owner = solutionOwnerIdentity(this.currentSolution);
    return admins.filter(
      (admin) =>
        admin.authorAccountId !== owner?.authorAccountId &&
        this.normalizeEmail(admin.authorEmail) !== owner?.authorEmail
    );
  }

  get canLeaveSolution(): boolean {
    return !this.isAdminOfSolution && this.isCurrentUserParticipant();
  }

  openTransferOwnershipModal(): void {
    if (!this.canTransferOwnership || this.isTransferringOwnership) return;
    this.transferCandidates = this.profiles;
    this.transferOwnerQuery = '';
    this.selectedTransferOwner = null;
    this.keepPreviousOwnerAsAdmin = true;
    this.ownershipTransferError = '';
    this.ownershipTransferMessage = '';
    this.refreshTransferOwnerResults();
  }

  onTransferOwnerQueryChange(): void {
    if (this.selectedTransferOwner) {
      const selectedLabel = this.transferOwnerLabel(this.selectedTransferOwner);
      if (this.transferOwnerQuery !== selectedLabel) {
        this.selectedTransferOwner = null;
      }
    }
    this.searchDirectory(this.transferOwnerQuery, true);
  }

  selectTransferOwner(user: User): void {
    this.cancelSearch();
    this.selectedTransferOwner = user;
    this.transferOwnerQuery = this.transferOwnerLabel(user);
    this.transferOwnerResults = [];
    this.ownershipTransferError = '';
  }

  transferOwnerLabel(user: User): string {
    const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    return fullName ? `${fullName} (${user.email})` : user.email || '';
  }

  async submitOwnershipTransfer(): Promise<void> {
    const solutionId = this.currentSolution.solutionId || this.id;
    if (
      !solutionId ||
      !this.selectedTransferOwner ||
      !this.canTransferOwnership ||
      this.isTransferringOwnership
    ) {
      this.ownershipTransferError =
        'Select a registered user to become the new creator.';
      return;
    }

    this.isTransferringOwnership = true;
    this.ownershipTransferError = '';
    try {
      const newOwnerName = this.transferOwnerLabel(this.selectedTransferOwner);
      await this.solution.transferSolutionOwnership(
        solutionId,
        this.selectedTransferOwner,
        this.keepPreviousOwnerAsAdmin
      );
      this.ownershipTransferMessage = `Creator role transferred to ${newOwnerName}.`;
      this.isTransferringOwnership = false;
      this.closePanel();
    } catch (error: any) {
      console.error('Unable to transfer solution ownership:', error);
      this.ownershipTransferError =
        error?.message ||
        'The creator role could not be transferred. Please try again.';
    } finally {
      this.isTransferringOwnership = false;
    }
  }

  private refreshTransferOwnerResults(): void {
    const owner = this.displayedOwner;
    const query = this.normalizeEmail(this.transferOwnerQuery);
    const queryWords = query.split(/\s+/).filter(Boolean);
    const currentAdmins = new Set(
      (this.currentSolution.chosenAdmins || []).flatMap((admin) => [
        admin.authorAccountId,
        this.normalizeEmail(admin.authorEmail),
      ])
    );

    this.transferOwnerResults = this.transferCandidates
      .filter((user) => {
        if (!user.uid || !user.email) return false;
        if (
          user.uid === owner?.authorAccountId ||
          this.normalizeEmail(user.email) === owner?.authorEmail
        ) {
          return false;
        }
        if (!queryWords.length) {
          return (
            currentAdmins.has(user.uid) ||
            currentAdmins.has(this.normalizeEmail(user.email))
          );
        }
        const searchable = this.normalizeEmail(
          `${user.firstName || ''} ${user.lastName || ''} ${user.email}`
        );
        return queryWords.every((word) => searchable.includes(word));
      })
      .sort((left, right) => {
        const leftIsAdmin =
          currentAdmins.has(left.uid || '') ||
          currentAdmins.has(this.normalizeEmail(left.email));
        const rightIsAdmin =
          currentAdmins.has(right.uid || '') ||
          currentAdmins.has(this.normalizeEmail(right.email));
        if (leftIsAdmin !== rightIsAdmin) return leftIsAdmin ? -1 : 1;
        return this.transferOwnerLabel(left).localeCompare(
          this.transferOwnerLabel(right)
        );
      })
      .slice(0, 8);
  }

  async submitDeleteSolution() {
    const solutionId = this.currentSolution.solutionId || this.id;
    if (!solutionId || !this.isAdminOfSolution || this.isDeletingSolution) {
      return;
    }

    this.isDeletingSolution = true;
    this.workspaceAccessError = '';

    try {
      await this.solution.deleteSolution(solutionId);
      await this.router.navigate(['/problem-list-view']);
    } catch (error) {
      console.error('Error deleting solution:', error);
      this.workspaceAccessError = 'Could not delete this solution. Please try again.';
    } finally {
      this.isDeletingSolution = false;
    }
  }

  async submitLeaveSolution() {
    const solutionId = this.currentSolution.solutionId || this.id;
    const currentEmail = this.normalizeEmail(this.auth.currentUser?.email);
    if (!solutionId || !currentEmail || !this.canLeaveSolution || this.isLeavingSolution) {
      return;
    }

    this.isLeavingSolution = true;
    this.workspaceAccessError = '';

    const participants = this.getParticipantsArray().filter(
      (participant) => this.normalizeEmail(participant.name) !== currentEmail
    );
    const participantsHolder = this.normalizeParticipantEntries(
      this.currentSolution.participantsHolder
    ).filter((participant) => this.normalizeEmail(participant.name) !== currentEmail);

    try {
      await this.solution.updateSolutionFields(solutionId, {
        participants: participants as any,
        participantsHolder: participantsHolder as any,
      });
      this.currentSolution.participants = participants as any;
      this.currentSolution.participantsHolder = participantsHolder as any;

      await this.router.navigate(['/problem-list-view']);
    } catch (error) {
      console.error('Error leaving solution:', error);
      this.workspaceAccessError = 'Could not leave this solution. Please try again.';
    } finally {
      this.isLeavingSolution = false;
    }
  }

  async sendEmailToParticipant(email: string, role: InviteRole = 'designer') {
    const sendParticipantInvite = this.fns.httpsCallable('sendParticipantInvite');

    try {
      // Fetch the user data to check if they're registered
      const users = await firstValueFrom(
        this.auth.getUserFromEmail(email)
      );
      const isRegisteredUser = users && users.length > 0;
      const inviterName = `${this.auth.currentUser.firstName || ''} ${this.auth.currentUser.lastName || ''}`.trim() || 'A team member';
      const solutionRouteId = this.currentSolution.solutionId || this.id;
      const rolePath =
        role === 'evaluator'
          ? `https://newworld-game.org/problem-feedback/${solutionRouteId}`
          : role === 'designer'
            ? `https://newworld-game.org/dashboard/${solutionRouteId}`
            : `https://newworld-game.org/solution-details/${solutionRouteId}`;

      const emailData = {
        email,
        inviterName,
        title: this.currentSolution.title || 'Solution Lab',
        description: this.currentSolution.description || '',
        image: this.currentSolution.image || '',
        path: rolePath,
        type: 'solution',
        inviteRole: role,
        recipientName: isRegisteredUser ? `${users[0].firstName || ''} ${users[0].lastName || ''}`.trim() : '',
        isNewUser: !isRegisteredUser,
      };

      await firstValueFrom(sendParticipantInvite(emailData));
    } catch (error) {
      console.error(`Error sending invite to ${email}:`, error);
    }
  }

}
