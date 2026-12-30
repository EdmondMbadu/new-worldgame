import { publicationAdmin } from '../../services/publication-access';
import {archiveIds, authorPath, climateOverview, COLLECTION, publicationPath, Report, updateReport} from '../../../../functions/src/shared/publications';
import {PublicationCatalog} from '../../services/publication-catalog';
import {archivePage,historicalContent,overviewContent} from './historical-reader';
import { communityShareUrl, openSolutionShare } from 'src/app/utils/solution-share';
import { DOCUMENT } from '@angular/common';
import { inject, AfterViewChecked, Component, ElementRef, HostListener, Inject, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { ActivatedRoute, Router, UrlTree } from '@angular/router';
import { combineLatest, defer, firstValueFrom, Observable, retry, Subject, Subscription, take, takeUntil, timeout, TimeoutError, timer } from 'rxjs';
import { Solution } from 'src/app/models/solution';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { SolutionService } from 'src/app/services/solution.service';
import { TimeService } from 'src/app/services/time.service';
import { isSolutionOwner } from 'src/app/utils/solution-ownership';
import { prepareReaderContent, ReaderContent, READER_METHOD, safeReturnPath, solutionParticipantEmails } from './solution-reader-content';

type DialogMode = 'contents' | 'edit' | 'delete' | 'publish' | 'comment' | null;
interface ReaderParticipant { email: string; name: string; user: User | null; }

// Signed-in reports retain the original creator. Public reports already
// project the current owner's display name into authorName.
function readerByline(solution: Solution) {
  const ownerName = solution.ownerName?.trim();
  const ownerId = solution.ownerAccountId?.trim();
  const ownerEmail = solution.ownerEmail?.trim().toLowerCase();
  const hasOwner = Boolean(ownerName || ownerId || ownerEmail);
  const name = ownerName || solution.authorName?.trim();
  return {
    name: name && !name.includes('@') ? name : 'Solution team',
    uid: hasOwner ? ownerId : solution.authorAccountId,
    email: hasOwner ? ownerEmail : solution.authorEmail?.trim().toLowerCase(),
  };
}

@Component({
  selector: 'app-solution-view', templateUrl: './solution-view.component.html',
  styleUrls: ['./solution-view.component.css', './solution-reader-prose.css', './solution-reader-controls.css', './solution-reader-responsive.css', './solution-reader-credits.css'], standalone: false,
})
export class SolutionViewComponent implements OnInit, OnDestroy, AfterViewChecked {
  solutionId = '';
  currentSolution: Solution = {};
  byline = readerByline({});
  readonly authorPath=authorPath;
  readonly catalog=inject(PublicationCatalog);
  readonly publicationPath=publicationPath;
  readonly overviewId=climateOverview;
  publication?:Report;
  get historical(){return !!archiveIds[this.solutionId]||this.solutionId===climateOverview;}
  get correctionKey(){return this.publication?(this.publication.s?'a':'c')+this.publication.i:'';}
  private async edition(id:string, raw:string, generation:number){
    const current=()=>generation===this.generation && this.previousContent===raw &&
      this.state!=='missing' && this.state!=='error';
    try{
      const updates=this.catalog.updates().catch(()=>null);
      if(archiveIds[id]){
        const row=(await this.catalog.archive()).find(r=>r.i===archiveIds[id]);
        if(!row || !current()) return;
        const page=await archivePage(row);
        if(!current()) return;
        // Show the typeset report as soon as the static files arrive.
        this.setReading(historicalContent(page,raw));
        this.publication=row;
        this.document.title=row.t+' · Global Solutions Lab';
        this.state='ready';
        const revision=(await updates)?.editions['a'+row.i];
        if(!current() || !revision || row.version!==revision.version)return;
        this.publication=updateReport(row,revision);
        this.setReading(historicalContent(page,raw,revision));
      }else{
        const row=(await updates)?.community.find(r=>r.i===id);
        if(!row || !current())return;
        this.publication=row;
        if(row.html) this.setReading(row.html);
      }
      this.document.title=this.publication.t+' · Global Solutions Lab';
    }catch{
      // Preserve access to the original if the static edition is unavailable.
    }finally{
      if(archiveIds[id] && current() && this.state==='loading'){
        this.setReading(raw);
        this.state='ready';
      }
    }
  }
  private setReading(content:string){
    this.reading=prepareReaderContent(content,this.document);
    this.method=READER_METHOD.map(step=>({...step,target:this.reading.headings.find(h=>h.kind===step.kind)?.id}));
    this.scheduleReader();
  }
  currentUser: User = {};
  state: 'loading' | 'ready' | 'missing' | 'error' = 'loading';
  reading: ReaderContent = { html: '', headings: [], minutes: 1, hasContent: false };
  method: { kind: string; label: string; target?: string }[] = [];
  goals: { number: number; label: string; color: string }[] = [];
  returnUrl: UrlTree;
  readerTheme: 'light' | 'dark' = 'light';
  activeHeading = '';
  pastHeader = false;
  coverFailed = false;
  audioFailed = false;
  isLoggedIn = false;
  readonly isAdmin = publicationAdmin();
  isContributorOfThisSolution = false;
  iscreatorOfThisSolution = false;
  teamMembers: User[] = [];
  participants: ReaderParticipant[] = [];
  comments: any[] = [];
  commentAuthors: (User | null)[] = [];
  comment = '';
  busy = false;
  likePending = false;
  dialogMode: DialogMode = null;
  notice = '';
  actionError = '';
  timeElapsed = '';
  private readonly destroy$ = new Subject<void>();
  private readonly routeCancel$ = new Subject<void>();
  private solutionSub?: Subscription;
  private generation = 0;
  private destroyed = false;
  private previousContent: string | null = null;
  private boundContent: ReaderContent | null = null;
  private teamKey: string | null = null;
  private commentsKey = '';
  private profiles = new Map<string, Promise<User | null>>();
  private body?: HTMLElement;
  private progress?: HTMLElement;
  private resize?: ResizeObserver;
  private frame = 0;
  private setupFrame = 0;
  private positions: { id: string; top: number }[] = [];
  private oldTitle: string;
  private previousOverflow: string | null = null;
  private previousGutter = '';
  private readonly goalColors = ['#E5243B','#DDA63A','#4C9F38','#C5192D','#FF3A21','#26BDE2','#FCC30B','#A21942','#FD6925','#DD1367','#FD9D24','#BF8B2E','#3F7E44','#0A97D9','#56C02B','#00689D','#19486A'];

  @ViewChild('actionDialog') actionDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('participantDetails') participantDetails?: ElementRef<HTMLDetailsElement>;
  @ViewChild('reportBody') set reportBody(ref: ElementRef<HTMLElement> | undefined) {
    this.body?.removeEventListener('error', this.reportImageError, true);
    this.body = ref?.nativeElement;
    this.boundContent = null;
    this.body?.addEventListener('error', this.reportImageError, true);
    this.scheduleReader();
  }
  @ViewChild('readingProgress') set readingProgress(ref: ElementRef<HTMLElement> | undefined) { this.progress = ref?.nativeElement; }

  constructor(
    public auth: AuthService, private solution: SolutionService, private activatedRoute: ActivatedRoute,
    private time: TimeService, public data: DataService, private router: Router,
    private fns: AngularFireFunctions, private zone: NgZone,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.returnUrl = this.router.parseUrl('/home');
    this.oldTitle = document.title;
    try {
      const saved = document.defaultView?.localStorage.getItem('gsl.theme') || document.defaultView?.localStorage.getItem('theme');
      this.readerTheme = saved === 'dark' || (!saved && document.documentElement.classList.contains('dark')) ? 'dark' : 'light';
    } catch { this.readerTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'; }
  }

  ngOnInit(): void {
    this.previousGutter = this.document.documentElement.style.scrollbarGutter;
    this.document.documentElement.style.scrollbarGutter = 'stable';
    this.data.setTheme(this.readerTheme);
    this.data.currentTheme.pipe(takeUntil(this.destroy$)).subscribe(theme => {
      this.readerTheme = theme === 'dark' ? 'dark' : 'light';
      try { this.document.defaultView?.localStorage.setItem('gsl.theme', this.readerTheme); } catch { /* storage is optional */ }
    });
    this.activatedRoute.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe(params => {
      this.returnUrl = this.router.parseUrl(safeReturnPath(params.get('returnTo')));
    });
    combineLatest([this.activatedRoute.paramMap, this.auth.user$]).pipe(takeUntil(this.destroy$)).subscribe(([params, user]) => {
      const id = params.get('id') || '';
      const accountChanged = this.currentUser.uid !== user?.uid;
      this.currentUser = user || {};
      this.isLoggedIn = Boolean(user?.uid);
      if (id !== this.solutionId || accountChanged || !id) this.loadSolutionData(id);
      else this.updatePermissions();
    });
    this.zone.runOutsideAngular(() => {
      this.document.defaultView?.addEventListener('scroll', this.onScroll, { passive: true });
      this.document.defaultView?.addEventListener('resize', this.onResize);
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true; this.generation++;
    this.routeCancel$.next(); this.routeCancel$.complete();
    this.destroy$.next(); this.destroy$.complete(); this.solutionSub?.unsubscribe();
    this.resize?.disconnect();
    this.body?.removeEventListener('error', this.reportImageError, true);
    this.document.defaultView?.removeEventListener('scroll', this.onScroll);
    this.document.defaultView?.removeEventListener('resize', this.onResize);
    this.document.defaultView?.cancelAnimationFrame(this.frame);
    this.document.defaultView?.cancelAnimationFrame(this.setupFrame);
    this.shareDialog?.close();
    this.actionDialog?.nativeElement.close();
    this.restoreScrolling();
    this.document.documentElement.style.scrollbarGutter = this.previousGutter;
    this.document.title = this.oldTitle;
  }

  ngAfterViewChecked(): void {
    if (!this.body || this.boundContent === this.reading) return;
    this.boundContent = this.reading;
    for (const {key, id} of this.reading.anchors || []) {
      const target = this.body.querySelector<HTMLElement>(`.${key}`);
      if (target) target.id = id;
    }
    for (const table of Array.from(this.body.querySelectorAll<HTMLElement>('.reader-table'))) table.tabIndex = 0;
    this.scheduleReader();
  }

  loadSolutionData(id: string): void {
    this.solutionSub?.unsubscribe(); this.generation++;
    this.shareDialog?.close();
    this.routeCancel$.next();
    this.solutionId = id; this.state = 'loading'; this.currentSolution = {};
    this.document.title = this.oldTitle;
    this.previousContent = null; this.teamKey = null; this.commentsKey = '';
    this.reading = { html: '', headings: [], minutes: 1, hasContent: false };
    this.teamMembers = []; this.comments = []; this.commentAuthors = []; this.goals = []; this.method = [];
    this.participants = [];
    this.closeParticipants();
    this.isContributorOfThisSolution = false; this.iscreatorOfThisSolution = false;
    this.notice = ''; this.actionError = ''; this.comment = ''; this.activeHeading = ''; this.positions = [];
    this.coverFailed = false; this.audioFailed = false; this.busy = false; this.likePending = false;
    this.closeDialog(); this.resize?.disconnect();
    this.document.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
    if (!id) { this.state = 'missing'; return; }
    this.publication=undefined;
    if(archiveIds[id]&&!this.isLoggedIn){
      const generation=this.generation;
      void this.catalog.archive().then(rows=>{
        if(generation!==this.generation)return;
        const row=rows.find(r=>r.i===archiveIds[id]);
        if(row)this.document.location.replace(publicationPath(row));
        else this.state='missing';
      }).catch(()=>{if(generation===this.generation)this.state='error';});
      return;
    }
    this.solutionSub = this.reportStream(id).pipe(takeUntil(this.destroy$)).subscribe({
      next: item => {
        if (!item) { this.state = 'missing'; this.previousContent = null; return; }
        if (item.image !== this.currentSolution.image) this.coverFailed = false;
        if (item.audioFile !== this.currentSolution.audioFile) this.audioFailed = false;
        this.currentSolution = { ...item, solutionId: id };
        this.byline = readerByline(item);
        if(this.historical) this.byline.name=COLLECTION;
        this.timeElapsed = this.dateLabel(item.submissionDate || item.creationDate);
        const raw = typeof item.content === 'string' ? item.content : '';
        if (raw !== this.previousContent) {
          this.previousContent = raw;
          if(!archiveIds[id]) this.setReading(id===climateOverview?overviewContent(raw,this.document):raw);
          if(archiveIds[id]||item.statusForPublication==='approved'||!this.isLoggedIn)void this.edition(id,raw,this.generation);
        }
        this.goals = this.readGoals(item.sdgs);
        if (this.isLoggedIn) { this.updatePermissions(); this.loadTeam(); }
        this.loadComments(item.comments);
        this.document.title = `${this.publication?.t || item.title?.trim() || 'Community solution'} · Global Solutions Lab`;
        if(!archiveIds[id] || this.publication) this.state = 'ready';
      },
      error: error => {
        this.state = ['functions/not-found', 'functions/permission-denied', 'permission-denied'].includes(error?.code)
          ? 'missing' : 'error';
      },
    });
  }

  private reportStream(id: string): Observable<Solution | null | undefined> {
    if (this.isLoggedIn) return this.solution.getSolution(id).pipe(timeout({ first: 20000 }));

    // Start a fresh callable on retry. Never retry a visibility or rate-limit decision.
    return defer(() => this.solution.getPublicCommunitySolutionPreview(id)).pipe(
      timeout({ first: 20000 }),
      retry({
        count: 1,
        delay: error => {
          if (error instanceof TimeoutError ||
              ['functions/unavailable', 'functions/deadline-exceeded', 'functions/internal'].includes(error?.code)) {
            return timer(600);
          }
          throw error;
        },
      }),
    );
  }

  private updatePermissions(): void {
    const email = this.currentUser.email?.toLowerCase();
    this.iscreatorOfThisSolution = isSolutionOwner(this.currentSolution, this.currentUser);
    this.isContributorOfThisSolution = this.iscreatorOfThisSolution || Boolean(email && (
      solutionParticipantEmails(this.currentSolution.participants).includes(email)
      || this.currentSolution.teamMemberEmails?.some(e => e.toLowerCase() === email)
    ));
  }
  private async loadTeam(): Promise<void> {
    const emails = solutionParticipantEmails(this.currentSolution.participants);
    const key = JSON.stringify([emails, this.byline.email, this.byline.name]);
    if (key === this.teamKey) return;
    this.teamKey = key;
    this.closeParticipants();
    // Establish the count and order before profile requests finish. Missing
    // profiles remain represented without publishing their email addresses.
    this.participants = emails.map((email, index) => ({
      email, name: email === this.byline.email ? this.byline.name : `Participant ${index + 1}`, user: null,
    }));
    const generation = this.generation;
    const users = await Promise.all(emails.map(async email => {
      try { return (await firstValueFrom(this.auth.getUserFromEmail(email).pipe(take(1), timeout(8000), takeUntil(this.destroy$), takeUntil(this.routeCancel$))))?.[0] || null; }
      catch { return null; }
    }));
    if (generation !== this.generation || this.destroyed || key !== this.teamKey) return;
    this.participants = this.participants.map((member, index) => {
      const user = users[index];
      const name = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
      return {...member, user, name: name || member.name};
    });
    const seen = new Set<string>();
    this.teamMembers = users.filter((user): user is User => {
      if (!user) return false; const identity = user.uid || user.email || '';
      if (!identity || seen.has(identity)) return false; seen.add(identity); return true;
    });
  }
  participantInitials(member: ReaderParticipant): string {
    return member.user ? this.getCommentAuthorInitials(member.user) : '·';
  }
  trackParticipant(_index: number, member: ReaderParticipant): string { return member.email; }
  private closeParticipants(): void { this.participantDetails?.nativeElement.removeAttribute('open'); }
  @HostListener('document:click', ['$event'])
  dismissParticipants(event: MouseEvent): void {
    const details = this.participantDetails?.nativeElement;
    if (details?.open && !details.contains(event.target as Node)) this.closeParticipants();
  }
  closeParticipantsOnEscape(event: Event): void {
    if (!this.participantDetails?.nativeElement.open) return;
    event.preventDefault(); event.stopPropagation();
    this.closeParticipants(); this.participantDetails.nativeElement.querySelector('summary')?.focus();
  }
  private profile(id: string): Promise<User | null> {
    if (!this.profiles.has(id)) this.profiles.set(id, firstValueFrom(this.auth.getAUser(id).pipe(take(1), timeout(8000), takeUntil(this.destroy$))).then(user => user || null).catch(() => null));
    return this.profiles.get(id)!;
  }
  private async loadComments(input: unknown): Promise<void> {
    const comments = Array.isArray(input) ? input.filter(c => c && typeof c === 'object') : [];
    const key = JSON.stringify(comments); if (key === this.commentsKey) return;
    const knownAuthors = new Map(this.comments.map((comment, index) => [comment.authorId, this.commentAuthors[index]]));
    this.commentsKey = key; this.comments = comments;
    this.commentAuthors = comments.map(comment => knownAuthors.get(comment.authorId) || null);
    if (!this.isLoggedIn) return;
    const generation = this.generation;
    const authors = await Promise.all(comments.map(c => c.authorId ? this.profile(c.authorId) : Promise.resolve(null)));
    if (generation === this.generation && !this.destroyed && key === this.commentsKey) this.commentAuthors = authors;
  }

  toggleTheme(): void {
    this.readerTheme = this.readerTheme === 'dark' ? 'light' : 'dark'; this.data.setTheme(this.readerTheme);
    try { this.document.defaultView?.localStorage.setItem('gsl.theme', this.readerTheme); } catch { /* storage is optional */ }
  }
  get coverUrl(): string { return typeof this.currentSolution.image === 'string' ? this.currentSolution.image.trim() : ''; }
  get areaLabel(): string { return this.currentSolution.solutionArea || this.currentSolution.category || 'Community solution'; }
  get liked(): boolean { return Boolean(this.currentUser.uid && Array.isArray(this.currentSolution.likes) && this.currentSolution.likes.includes(this.currentUser.uid)); }
  count(value: unknown): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0; }
  get reviewCount(): number { return this.count(this.currentSolution.numberofTimesEvaluated) || this.currentSolution.evaluationDetails?.length || 0; }
  get evaluationScore(): number | null {
    const n = Number.parseFloat(this.currentSolution.evaluationSummary?.average || '');
    return Number.isFinite(n) && n >= 0 && n <= 10 && (n > 0 || this.reviewCount > 0) ? n : null;
  }
  get evaluationMetrics(): { label: string; value: number | null }[] {
    return ['achievable','feasible','economical','ecological','equitable','understandable'].map(key => {
      const value = Number.parseFloat((this.currentSolution.evaluationSummary as any)?.[key] || '');
      return { label: key.charAt(0).toUpperCase() + key.slice(1), value: Number.isFinite(value) && value >= 0 && value <= 10 ? value : null };
    });
  }
  dateLabel(value?: string): string {
    if (!value || !/^\d{1,2}-\d{1,2}-\d{4}-/.test(value)) return '';
    try { const label = this.time.timeAgo(value); return label === 'Invalid Date' ? '' : label; } catch { return ''; }
  }
  private readGoals(input: unknown): { number: number; label: string; color: string }[] {
    if (!Array.isArray(input)) return [];
    const result = new Map<number, { number: number; label: string; color: string }>();
    for (const value of input) {
      const match = String(value).match(/^(?:SDG\s*)?(\d{1,2})\b\s*(.*)/i); if (!match) continue;
      const number = Number(match[1]); if (number < 1 || number > 17) continue;
      result.set(number, { number, label: match[2].trim() || `Goal ${number}`, color: this.goalColors[number - 1] });
    }
    return [...result.values()];
  }
  getCommentAuthorName(user?: User | null, comment?: any): string { return `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || comment?.authorName || 'Community member'; }
  getCommentAuthorInitials(user?: User | null, comment?: any): string { return this.getCommentAuthorName(user, comment).split(/\s+/).filter(Boolean).slice(0,2).map(s => s[0]).join('').toUpperCase(); }
  getUserAvatarUrl(user?: User | null): string { return user?.profilePicture?.downloadURL || user?.profilePicPath || ''; }
  getCommentAuthorRoute(user?: User | null): string[] | null { return user?.uid ? user.uid === this.currentUser.uid ? ['/profile'] : ['/user-profile', user.uid] : null; }
  trackComment(index: number, comment: any): string { return comment.messageId || `${comment.authorId || ''}:${comment.date || ''}:${index}`; }
  hideAvatar(event: Event): void { (event.target as HTMLImageElement).hidden = true; }
  private reportImageError = (event: Event): void => {
    const image = event.target as HTMLImageElement;
    if (image.tagName !== 'IMG') return;
    image.classList.add('reader-image-broken');
    image.alt = image.alt || 'Report image unavailable';
  };

  private scheduleReader(): void {
    const view = this.document.defaultView; if (!view || this.destroyed) return;
    view.cancelAnimationFrame(this.setupFrame);
    this.zone.runOutsideAngular(() => { this.setupFrame = view.requestAnimationFrame(() => {
      this.resize?.disconnect(); if (!this.body) return;
      this.onResize();
      if (typeof ResizeObserver !== 'undefined') { this.resize = new ResizeObserver(this.onResize); this.resize.observe(this.body); }
      const fragment = this.activatedRoute.snapshot.fragment;
      if (fragment && this.reading.anchors?.some(h => h.id === fragment)) this.jumpTo(fragment, undefined, false);
    }); });
  }
  private onResize = (): void => {
    const scroll = this.document.defaultView?.scrollY || 0;
    this.positions = this.reading.headings.map(h => ({ id: h.id, top: (this.readerTarget(h.id)?.getBoundingClientRect().top || 0) + scroll }));
    this.onScroll();
  };
  private onScroll = (): void => {
    const view = this.document.defaultView; if (!view || this.frame) return;
    this.frame = view.requestAnimationFrame(() => {
      this.frame = 0; if (!this.body) return;
      const rect = this.body.getBoundingClientRect();
      const fraction = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height - view.innerHeight * .6)));
      if (this.progress) this.progress.style.transform = `scaleX(${fraction})`;
      let active = ''; for (const h of this.positions) if (h.top <= view.scrollY + 140) active = h.id;
      const past = view.scrollY > 400;
      if (active !== this.activeHeading || past !== this.pastHeader) this.zone.run(() => { this.activeHeading = active; this.pastHeader = past; });
    });
  };
  jumpTo(id: string, event?: Event, smooth = true): void {
    event?.preventDefault();
    const el = this.readerTarget(id); if (!el) return;
    this.closeDialog();
    const reduced = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: smooth && !reduced ? 'smooth' : 'instant', block: 'start' });
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }
  private readerTarget(id: string): HTMLElement | null {
    const anchor = Array.from(this.body?.querySelectorAll<HTMLElement>('.reader-anchor') || []).find(a => a.id === id);
    return anchor || this.document.getElementById(id);
  }
  reportClick(event: MouseEvent): void {
    const a = (event.target as Element).closest('a[href^="#"]');
    if (a) { const id = a.getAttribute('href')?.slice(1); if (id) this.jumpTo(id, event); }
  }

  openDialog(mode: DialogMode): void {
    this.dialogMode = mode; this.actionError = '';
    if (this.previousOverflow === null) this.previousOverflow = this.document.body.style.overflow;
    this.document.body.style.overflow = 'hidden';
    this.actionDialog?.nativeElement.showModal();
  }
  private restoreScrolling(): void {
    if (this.previousOverflow !== null) this.document.body.style.overflow = this.previousOverflow;
    this.previousOverflow = null;
  }
  dialogClosed(): void { this.dialogMode = null; this.restoreScrolling(); }
  closeDialog(): void { if (this.busy) return; this.actionDialog?.nativeElement.close(); this.dialogClosed(); }
  cancelDialog(event: Event): void { if (this.busy) event.preventDefault(); else this.dialogClosed(); }
  backdropClick(event: MouseEvent): void {
    const dialog = this.actionDialog?.nativeElement;
    if (event.target !== dialog || !dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) this.closeDialog();
  }
  goToEvaluationSummary(): void { void this.router.navigate(['/evaluation-summary', this.solutionId]); }
  redirectToLogin(action: 'like' | 'comment'): void { void this.router.navigate(['/login'], { queryParams: { redirectTo: this.router.url, intent: action } }); }
  async addLike(): Promise<void> {
    if (!this.currentUser.uid) { this.redirectToLogin('like'); return; }
    if (this.likePending) return;
    const id = this.solutionId; const wasLiked = this.liked;
    const likes = Array.isArray(this.currentSolution.likes) ? this.currentSolution.likes : [];
    const snapshot = { ...this.currentSolution, numLike: String(this.count(this.currentSolution.numLike)), likes: wasLiked ? likes.filter(uid => uid !== this.currentUser.uid) : [...likes, this.currentUser.uid] };
    this.likePending = true; this.notice = '';
    try { await (wasLiked ? this.solution.removeLikes(snapshot) : this.solution.addLikes(snapshot)); }
    catch { if (id === this.solutionId) this.notice = 'Could not update your like. Please try again.'; }
    finally { if (id === this.solutionId) this.likePending = false; }
  }
  get readerUrl(): string { return `${this.document.location.origin}/solution-view/${encodeURIComponent(this.solutionId)}`; }
  get shareUrl(): string { return this.publication?.s?this.document.location.origin+publicationPath(this.publication):communityShareUrl('/solution-view', this.solutionId); }
  private shareDialog?: HTMLDialogElement;
  get canShare(): boolean {
    const item = this.currentSolution;
    return item.isPrivate !== true && item.communityVisibility !== 'private' && item.feedEligible !== false;
  }

  shareSolution(): void {
    if (!this.canShare || !this.solutionId) return;
    const snapshot = { ...this.currentSolution, numShare: String(this.count(this.currentSolution.numShare)) };
    this.shareDialog = openSolutionShare({
      title: this.currentSolution.title || 'Community solution',
      image: this.coverUrl,
      url: this.shareUrl,
      dark: this.readerTheme === 'dark',
      onShare: () => {
        if (this.isLoggedIn) void this.solution.addNumShare(snapshot).catch(() => {});
      },
    });
  }

  addComment(): void {
    if (!this.currentUser.uid) { this.redirectToLogin('comment'); return; }
    if (!this.comment.trim()) return;
    this.openDialog('comment');
  }
  async confirmAction(): Promise<void> {
    if (this.busy) return; const mode = this.dialogMode; const id = this.solutionId;
    if (mode === 'comment' && !this.currentUser.uid) { this.closeDialog(); this.redirectToLogin('comment'); return; }
    if ((mode !== 'comment' && !this.isAdmin()) || (['edit','publish'].includes(mode || '') && !this.isContributorOfThisSolution) || (mode === 'delete' && !this.iscreatorOfThisSolution)) {
      this.actionError = 'You no longer have permission to make this change.'; return;
    }
    this.busy = true; this.actionError = '';
    try {
      if (mode === 'comment') {
        const content = this.comment.trim(); if (!content) return;
        const next = [...this.comments, { authorId: this.currentUser.uid, authorName: this.getCommentAuthorName(this.currentUser), date: this.time.todaysDate(), content, likes: '0', dislikes: '0' }];
        await this.solution.addCommentToSolution(this.currentSolution, next);
        if (id === this.solutionId) { this.comment = ''; this.notifyComment(); this.notice = 'Comment posted.'; }
      } else if (mode === 'edit') {
        await this.solution.editSolutionAfterInitialSubmission(id, { ...this.currentSolution, evaluators: (this.currentSolution.evaluators || []).map(e => ({ ...e, evaluated: 'false' })) });
        if (id === this.solutionId) void this.router.navigate(['/dashboard', id]);
      } else if (mode === 'delete') {
        await this.solution.deleteSolution(id);
        if (id === this.solutionId) void this.router.navigateByUrl(this.returnUrl);
      } else if (mode === 'publish') {
        const evaluators = [...(this.currentSolution.evaluators || [])];
        for (const name of ['mbadungoma@gmail.com','medard@1earthgame.org','jimwalker@mindpalace.com','newworld@newworld-game.org','globalsollab@gmail.com']) if (!evaluators.some(e => e.name === name)) evaluators.push({ name });
        await this.solution.submitSolutionForPublication(id, { ...this.currentSolution, statusForPublication: 'pending', evaluators });
        if (id === this.solutionId) { this.notifyPublication(); this.notice = 'Submitted for publication review.'; }
      }
      if (id === this.solutionId) { this.busy = false; this.closeDialog(); }
    } catch { if (id === this.solutionId) this.actionError = 'This could not be saved. Please try again.'; }
    finally { if (id === this.solutionId) this.busy = false; }
  }
  private notifyComment(): void {
    const send = this.fns.httpsCallable('commentNotificationEmail');
    for (const member of this.teamMembers) if (member.email) send({ email: member.email, subject: `${this.getCommentAuthorName(this.currentUser)} has commented on your Global Solutions Lab solution: ${this.currentSolution.title}`, path: this.readerUrl }).pipe(take(1)).subscribe({ error: () => {} });
  }
  private notifyPublication(): void {
    this.fns.httpsCallable('solutionEvaluationInvite')({ email: 'newworld@newworld-game.org', subject: 'Call for Publication: Evaluation of Global Solutions Lab Solution', title: this.currentSolution.title, description: `${this.currentSolution.title} by ${this.byline.name}`, path: `${this.document.location.origin}/problem-feedback/${this.solutionId}` }).pipe(take(1)).subscribe({ error: () => {} });
  }
}
