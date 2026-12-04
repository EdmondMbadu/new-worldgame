import { DOCUMENT } from '@angular/common';
import { AfterViewChecked, Component, ElementRef, HostListener, Inject, NgZone, OnDestroy, OnInit, SecurityContext, ViewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { Subscription, firstValueFrom, from, Subject, combineLatest, take, takeUntil, timeout } from 'rxjs';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { ActivatedRoute, Router } from '@angular/router';
import { Solution } from 'src/app/models/solution';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { SolutionService } from 'src/app/services/solution.service';
import { TimeService } from 'src/app/services/time.service';
import { isSolutionOwner } from 'src/app/utils/solution-ownership';
import { safeReturnPath, solutionParticipantEmails } from '../solution-view/solution-reader-content';
import { SolutionReaderLayout } from '../solution-view/solution-reader-layout';
import { detectSupportedContentLanguage, normalizeSupportedContentLanguage, shouldOfferContentTranslation, SupportedContentLanguage, } from './solution-content-language';
type SolutionPreviewContentView = 'latest' | 'draft' | 'published';
type ContentTranslationLanguage = SupportedContentLanguage;
interface CommunityContentTranslation {
    translations: Record<string, string>;
    sourceLanguage: string;
    targetLanguage: ContentTranslationLanguage;
    alreadyInTargetLanguage: boolean;
    cacheHit: boolean;
}
interface CommentTranslationState {
    loading: boolean;
    showOriginal: boolean;
    errorKey: string;
    result?: CommunityContentTranslation;
}
interface SolutionPreviewAnswer {
    key: string;
    label: string;
    content: string;
}
interface SolutionPreviewSection {
    step: number;
    title: string;
    description: string;
    icon: string;
    total: number;
    answers: SolutionPreviewAnswer[];
}
const SOLUTION_STEP_SECTIONS: Array<Omit<SolutionPreviewSection, 'answers' | 'total' | 'title' | 'description'> & {
    titleKey: string;
    descriptionKey: string;
    questions: Array<{
        key: string;
        labelKey: string;
    }>;
}> = [
    {
        step: 1,
        titleKey: 'solutionPreview.steps.step1.title',
        descriptionKey: 'solutionPreview.steps.step1.description',
        icon: 'search_insights',
        questions: [
            { key: 'S1-A', labelKey: 'solutionPreview.steps.questions.S1-A' },
            { key: 'S1-B', labelKey: 'solutionPreview.steps.questions.S1-B' },
            { key: 'S1-C', labelKey: 'solutionPreview.steps.questions.S1-C' },
            { key: 'S1-D', labelKey: 'solutionPreview.steps.questions.S1-D' },
        ],
    },
    {
        step: 2,
        titleKey: 'solutionPreview.steps.step2.title',
        descriptionKey: 'solutionPreview.steps.step2.description',
        icon: 'flag',
        questions: [
            { key: 'S2-A', labelKey: 'solutionPreview.steps.questions.S2-A' },
            { key: 'S2-B', labelKey: 'solutionPreview.steps.questions.S2-B' },
        ],
    },
    {
        step: 3,
        titleKey: 'solutionPreview.steps.step3.title',
        descriptionKey: 'solutionPreview.steps.step3.description',
        icon: 'lightbulb',
        questions: [
            { key: 'S3-A', labelKey: 'solutionPreview.steps.questions.S3-A' },
            { key: 'S3-B', labelKey: 'solutionPreview.steps.questions.S3-B' },
            { key: 'S3-C', labelKey: 'solutionPreview.steps.questions.S3-C' },
            { key: 'S3-D', labelKey: 'solutionPreview.steps.questions.S3-D' },
            {
                key: 'S3-E',
                labelKey: 'solutionPreview.steps.questions.S3-E',
            },
        ],
    },
    {
        step: 4,
        titleKey: 'solutionPreview.steps.step4.title',
        descriptionKey: 'solutionPreview.steps.step4.description',
        icon: 'account_tree',
        questions: [
            { key: 'S4-A', labelKey: 'solutionPreview.steps.questions.S4-A' },
            { key: 'S4-B', labelKey: 'solutionPreview.steps.questions.S4-B' },
            { key: 'S4-C', labelKey: 'solutionPreview.steps.questions.S4-C' },
            { key: 'S4-D', labelKey: 'solutionPreview.steps.questions.S4-D' },
            { key: 'S4-E', labelKey: 'solutionPreview.steps.questions.S4-E' },
            { key: 'S4-F', labelKey: 'solutionPreview.steps.questions.S4-F' },
            { key: 'S4-G', labelKey: 'solutionPreview.steps.questions.S4-G' },
            { key: 'S4-H', labelKey: 'solutionPreview.steps.questions.S4-H' },
            { key: 'S4-I', labelKey: 'solutionPreview.steps.questions.S4-I' },
            { key: 'S4-J', labelKey: 'solutionPreview.steps.questions.S4-J' },
            { key: 'S4-K', labelKey: 'solutionPreview.steps.questions.S4-K' },
            { key: 'S4-L', labelKey: 'solutionPreview.steps.questions.S4-L' },
            { key: 'S4-M', labelKey: 'solutionPreview.steps.questions.S4-M' },
            { key: 'S4-N', labelKey: 'solutionPreview.steps.questions.S4-N' },
        ],
    },
];
@Component({
    selector: 'app-solution-preview',
    templateUrl: './solution-preview.component.html',
    styleUrls: ['../solution-view/solution-view.component.css', '../solution-view/solution-reader-prose.css', '../solution-view/solution-reader-controls.css', '../solution-view/solution-reader-responsive.css', '../solution-view/solution-reader-credits.css', './solution-preview.component.css'],
    standalone: false
})
export class SolutionPreviewComponent implements OnInit, OnDestroy, AfterViewChecked {
    readonly layout: SolutionReaderLayout;
    readerTheme: 'light' | 'dark' = 'light';
    participants: {
        email: string;
        name: string;
        user: User | null;
    }[] = [];
    goals: {
        number: number;
        label: string;
        color: string;
    }[] = [];
    previewDialog: 'contents' | 'share' | 'submit' | 'edit' | 'delete' | null = null;
    actionError = '';
    actionBusy = false;
    likePending = false;
    shareNotice = '';
    exportError = '';
    private readonly destroy$ = new Subject<void>();
    private readonly routeCancel$ = new Subject<void>();
    private generation = 0;
    private destroyed = false;
    private loadedForUid: string | null = null;
    private teamKey = '';
    private commentKey = '';
    private communityRows: any[] = [];
    private profiles = new Map<string, Promise<User | null>>();
    private commentsGeneration = 0;
    private oldTitle: string;
    private oldOverflow: string | null = null;
    private feedbackTimer?: ReturnType<typeof setTimeout>;
    private pendingFocus = false;
    private contentSignature = '';
    private subtitleSource = '';
    private subtitleValue = '';
    @ViewChild('reportBody')
    reportBody?: ElementRef<HTMLElement>;
    @ViewChild('readingProgress')
    readingProgress?: ElementRef<HTMLElement>;
    @ViewChild('actionDialog')
    actionDialog?: ElementRef<HTMLDialogElement>;
    @ViewChild('participantDetails')
    participantDetails?: ElementRef<HTMLDetailsElement>;
    solutionId: any = '';
    currentSolution: Solution = {};
    isContributorOfThisSolution: boolean = false;
    iscreatorOfThisSolution: boolean = false;
    currentUser: User = {};
    timeElapsed: string = '';
    comments: any[] = [];
    commentTimeElapsed: string[] = [];
    comment: string = '';
    commentAuthors: (User | null)[] = [];
    evaluators: any[] = [];
    isLoading: boolean = false;
    isLoadingSolution = true;
    solutionAccessError = '';
    commentSaving = false;
    commentError = '';
    commentSuccess = '';
    returnTo = '/home';
    activePreviewView: SolutionPreviewContentView = 'latest';
    developmentSections: SolutionPreviewSection[] = [];
    solutionTranslationLoading = false;
    solutionTranslationErrorKey = '';
    private solutionTranslations = new Map<string, CommunityContentTranslation>();
    private solutionOriginalKeys = new Set<string>();
    private commentTranslationStates = new Map<string, CommentTranslationState>();
    private detectedSolutionLanguages = new Map<SolutionPreviewContentView, SupportedContentLanguage | null>();
    private previewViewSolutionId = '';
    private solutionSub?: Subscription;
    private communityCommentsSub?: Subscription;
    teamMembers: User[] = [];
    constructor(public auth: AuthService, private solution: SolutionService, private activatedRoute: ActivatedRoute, private time: TimeService, public data: DataService, public router: Router, private fns: AngularFireFunctions, private ngZone: NgZone, private translate: TranslateService, private sanitizer: DomSanitizer,
    @Inject(DOCUMENT)
    private document: Document) {
        this.layout = new SolutionReaderLayout(document, ngZone);
        this.oldTitle = document.title;
        try {
            const saved = document.defaultView?.localStorage.getItem('gsl.theme') || document.defaultView?.localStorage.getItem('theme');
            this.readerTheme = saved === 'dark' || (!saved && document.documentElement.classList.contains('dark')) ? 'dark' : 'light';
        }
        catch {
            this.readerTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        }
    }
    isLoggedIn: boolean = false;
    get isGuest(): boolean {
        return !this.isLoggedIn;
    }
    ngOnInit(): void {
        this.layout.start();
        this.data.setTheme(this.readerTheme);
        this.data.currentTheme.pipe(takeUntil(this.destroy$)).subscribe(theme => {
            this.readerTheme = theme === 'dark' ? 'dark' : 'light';
            try {
                this.document.defaultView?.localStorage.setItem('gsl.theme', this.readerTheme);
            }
            catch { }
        });
        this.translate.onLangChange.pipe(takeUntil(this.destroy$)).subscribe(() => this.refreshPreviewContentModel());
        this.activatedRoute.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe(params => {
            this.returnTo = safeReturnPath(params.get('returnTo'));
            this.pendingFocus = Boolean(params.get('messageId') || params.get('focus') === 'discussion');
        });
        combineLatest([this.activatedRoute.paramMap, this.auth.user$]).pipe(takeUntil(this.destroy$)).subscribe(([params, user]) => {
            const id = params.get('id') || '';
            const uid = user?.uid || '';
            this.currentUser = user || {};
            this.isLoggedIn = Boolean(uid);
            if (id !== this.solutionId || uid !== this.loadedForUid) {
                this.loadedForUid = uid;
                this.loadSolutionData(id);
            }
        });
    }
    ngAfterViewChecked(): void {
        this.layout.bind(this.reportBody?.nativeElement, this.readingProgress?.nativeElement);
        if (this.isLoadingSolution || this.solutionAccessError || !this.pendingFocus)
            return;
        const messageId = this.activatedRoute.snapshot.queryParamMap.get('messageId');
        const target = messageId ? this.document.getElementById(`comment-${messageId}`) : this.document.getElementById('discussion');
        if (!target)
            return;
        this.pendingFocus = false;
        this.ngZone.runOutsideAngular(() => this.document.defaultView?.requestAnimationFrame(() => { if (!this.destroyed)
            target.scrollIntoView({ behavior: 'instant', block: 'start' }); }));
    }
    ngOnDestroy(): void {
        this.destroyed = true;
        this.generation++;
        this.commentsGeneration++;
        this.routeCancel$.next();
        this.routeCancel$.complete();
        this.destroy$.next();
        this.destroy$.complete();
        this.solutionSub?.unsubscribe();
        this.communityCommentsSub?.unsubscribe();
        clearTimeout(this.feedbackTimer);
        this.actionDialog?.nativeElement.close();
        this.dialogClosed();
        this.layout.destroy();
        this.document.title = this.oldTitle;
    }
    async initializeComments(): Promise<void> {
        const generation = ++this.commentsGeneration;
        this.commentTimeElapsed = this.comments.map(c => this.commentTimeLabel(c));
        const prior = new Map(this.commentAuthors.filter((u): u is User => Boolean(u?.uid)).map(u => [u.uid, u]));
        this.commentAuthors = this.comments.map(c => prior.get(c.authorId) || null);
        if (!this.isLoggedIn)
            return;
        const users = await Promise.all(this.comments.map(c => {
            if (!c.authorId)
                return Promise.resolve(null);
            if (!this.profiles.has(c.authorId))
                this.profiles.set(c.authorId, firstValueFrom(this.auth.getAUser(c.authorId).pipe(take(1), timeout(8000), takeUntil(this.destroy$))).then(u => u || null).catch(() => null));
            return this.profiles.get(c.authorId)!;
        }));
        if (generation === this.commentsGeneration && !this.destroyed)
            this.commentAuthors = users;
    }
    private commentTimeLabel(comment: any): string {
        const date = comment?.createdAt?.toDate?.() ||
            (Number(comment?.createdAtMs)
                ? new Date(Number(comment.createdAtMs))
                : comment?.date && String(comment.date).includes('T')
                    ? new Date(comment.date)
                    : null);
        if (!date || Number.isNaN(date.getTime())) {
            try {
                const value = comment?.date ? this.time.timeAgo(comment.date) : '';
                return value === 'Invalid Date' ? '' : value;
            }
            catch {
                return '';
            }
        }
        const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
        if (seconds < 45)
            return 'Just now';
        if (seconds < 3600)
            return `${Math.floor(seconds / 60)}m ago`;
        if (seconds < 86400)
            return `${Math.floor(seconds / 3600)}h ago`;
        if (seconds < 604800)
            return `${Math.floor(seconds / 86400)}d ago`;
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
        });
    }
    getCommentAuthorName(user?: User | null, comment?: any): string {
        const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
        return (fullName ||
            comment?.authorName ||
            'Community member');
    }
    getCommentAuthorInitials(user?: User | null, comment?: any): string {
        const name = this.getCommentAuthorName(user, comment);
        const parts = name.trim().split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
        }
        if (parts.length === 1 && parts[0].length >= 2) {
            return parts[0].substring(0, 2).toUpperCase();
        }
        return 'NW';
    }
    getUserAvatarUrl(user?: User | null, comment?: any): string {
        return (user?.profilePicture?.downloadURL ||
            (user as any)?.profilePicPath ||
            comment?.authorAvatar ||
            '');
    }
    getCommentAuthorRoute(user?: User | null): string[] | null {
        if (!user?.uid) {
            return null;
        }
        if (this.auth.currentUser?.uid && user.uid === this.auth.currentUser.uid) {
            return ['/profile'];
        }
        return ['/user-profile', user.uid];
    }
    loadSolutionData(solutionId: string): void {
        this.solutionSub?.unsubscribe();
        this.communityCommentsSub?.unsubscribe();
        this.communityCommentsSub = undefined;
        this.routeCancel$.next();
        const generation = ++this.generation;
        this.commentsGeneration++;
        this.solutionId = solutionId;
        this.currentSolution = {};
        this.isLoadingSolution = true;
        this.solutionAccessError = '';
        this.solutionTranslations.clear();
        this.solutionOriginalKeys.clear();
        this.commentTranslationStates.clear();
        this.detectedSolutionLanguages.clear();
        this.solutionTranslationLoading = false;
        this.solutionTranslationErrorKey = '';
        this.contentSignature = '';
        this.previewViewSolutionId = '';
        this.iscreatorOfThisSolution = false;
        this.isContributorOfThisSolution = false;
        this.teamMembers = [];
        this.participants = [];
        this.teamKey = '';
        this.evaluators = [];
        this.comments = [];
        this.communityRows = [];
        this.commentAuthors = [];
        this.commentKey = '';
        this.goals = [];
        this.comment = '';
        this.commentError = '';
        this.commentSuccess = '';
        this.commentSaving = false;
        this.actionBusy = false;
        this.actionError = '';
        this.likePending = false;
        this.isLoading = false;
        this.exportError = '';
        this.shareNotice = '';
        clearTimeout(this.feedbackTimer);
        this.closeDialog();
        this.closeParticipants();
        this.layout.reset();
        const query = this.activatedRoute.snapshot.queryParamMap;
        this.pendingFocus = Boolean(query.get('messageId') || query.get('focus') === 'discussion');
        if (!solutionId) {
            this.solutionAccessError = 'This solution is not available.';
            this.isLoadingSolution = false;
            return;
        }
        if (!this.isLoggedIn) {
            void this.loadPublicSolutionData(solutionId, generation);
            return;
        }
        this.solutionSub = this.solution.getSolutionForNonAuthenticatedUser(solutionId).pipe(timeout({ first: 20000 }), takeUntil(this.destroy$)).subscribe({
            next: rows => { if (generation !== this.generation)
                return; if (!rows?.[0]) {
                this.solutionAccessError = 'This solution is unavailable or you no longer have access.';
                this.isLoadingSolution = false;
                return;
            } this.applyLoadedSolution({ ...rows[0], solutionId }, false); },
            error: () => { if (generation === this.generation) {
                this.isLoadingSolution = false;
                this.solutionAccessError = 'This solution could not be loaded. Please check your connection or access and try again.';
            } }
        });
    }
    private async loadPublicSolutionData(solutionId: string, generation: number): Promise<void> {
        try {
            const result = await firstValueFrom(from(this.solution.getPublicCommunitySolutionPreview(solutionId)).pipe(timeout(20000), takeUntil(this.routeCancel$), takeUntil(this.destroy$)));
            if (generation !== this.generation || this.destroyed)
                return;
            if (!result) {
                this.solutionAccessError = 'This community solution is not available.';
                this.isLoadingSolution = false;
                return;
            }
            this.applyLoadedSolution({ ...result, solutionId }, true);
        }
        catch {
            if (generation === this.generation && !this.destroyed) {
                this.isLoadingSolution = false;
                this.solutionAccessError = 'This community solution is private, unavailable, or could not be loaded.';
            }
        }
    }
    private applyLoadedSolution(loadedSolution: Solution, publicGuestView: boolean): void {
        if (loadedSolution.image !== this.currentSolution.image)
            this.layout.coverFailed = false;
        if (loadedSolution.audioFile !== this.currentSolution.audioFile)
            this.layout.audioFailed = false;
        this.currentSolution = loadedSolution;
        const signature = JSON.stringify([loadedSolution.title, loadedSolution.description, loadedSolution.content, loadedSolution.strategyReview, loadedSolution.status]);
        if (signature !== this.contentSignature) {
            this.contentSignature = signature;
            this.solutionTranslations.clear();
            this.solutionOriginalKeys.clear();
        }
        this.refreshPreviewContentModel();
        this.iscreatorOfThisSolution = !publicGuestView && isSolutionOwner(loadedSolution, this.currentUser);
        this.isContributorOfThisSolution = this.iscreatorOfThisSolution || Boolean(!publicGuestView && this.currentUser.email && this.solutionMemberEmails().includes(this.currentUser.email.toLowerCase()));
        this.timeElapsed = this.commentTimeLabel({ date: loadedSolution.submissionDate || loadedSolution.creationDate });
        this.evaluators = [...(loadedSolution.evaluators || [])];
        this.goals = this.readGoals(loadedSolution.sdgs);
        this.updateComments();
        if (!publicGuestView) {
            this.getMembers();
            if (!this.communityCommentsSub)
                this.watchCommunityComments();
        }
        this.isLoadingSolution = false;
        this.document.title = `${this.displayedSolutionTitle() || 'Community solution'} · Global Solutions Lab`;
    }
    private updateComments(): void {
        const legacy = Array.isArray(this.currentSolution.comments) ? this.currentSolution.comments : [];
        const comments = Array.from(new Map([...legacy, ...this.communityRows].filter(c => c && typeof c === 'object').map((c, i) => [c.messageId || `${c.authorId || 'legacy'}:${c.date || ''}:${i}`, c])).values());
        const key = JSON.stringify(comments);
        if (key === this.commentKey)
            return;
        this.commentKey = key;
        this.comments = comments;
        void this.initializeComments();
    }
    private redirectToLogin(focusDiscussion = false): void {
        const tree = this.router.parseUrl(this.router.url);
        if (focusDiscussion) {
            tree.queryParams = {
                ...tree.queryParams,
                focus: 'discussion',
            };
        }
        const redirectTo = this.router.serializeUrl(tree);
        this.auth.setRedirectUrl(redirectTo);
        sessionStorage.setItem('redirectTo', redirectTo);
        void this.router.navigate(['/login'], {
            queryParams: { redirectTo },
        });
    }
    signInToComment(): void {
        this.redirectToLogin(true);
    }
    signInToTranslate(): void {
        this.redirectToLogin(false);
    }
    async getMembers(): Promise<void> {
        const emails = this.solutionMemberEmails();
        const key = emails.join('|');
        if (key === this.teamKey)
            return;
        this.teamKey = key;
        const generation = this.generation;
        this.closeParticipants();
        this.participants = emails.map((email, i) => ({ email, name: email === this.currentSolution.authorEmail?.toLowerCase() && this.currentSolution.authorName ? this.currentSolution.authorName : `Participant ${i + 1}`, user: null }));
        const users = await Promise.all(emails.map(async (email) => { try {
            return (await firstValueFrom(this.auth.getUserFromEmail(email).pipe(take(1), timeout(8000), takeUntil(this.routeCancel$), takeUntil(this.destroy$))))?.[0] || null;
        }
        catch {
            return null;
        } }));
        if (generation !== this.generation || key !== this.teamKey || this.destroyed)
            return;
        this.participants = this.participants.map((member, i) => ({ ...member, user: users[i], name: `${users[i]?.firstName || ''} ${users[i]?.lastName || ''}`.trim() || member.name }));
        this.teamMembers = users.filter((u): u is User => Boolean(u));
    }
    get isInDevelopment(): boolean {
        return this.currentSolution.finished !== 'true';
    }
    get hasCompiledContent(): boolean {
        return this.hasMeaningfulContent(this.currentSolution.content);
    }
    get hasLatestWork(): boolean {
        return this.developmentSections.length > 0;
    }
    get hasTeamDraft(): boolean {
        return this.hasMeaningfulContent(this.currentSolution.strategyReview);
    }
    get hasAnyPreviewContent(): boolean {
        return (this.hasLatestWork ||
            this.hasTeamDraft ||
            this.hasCompiledContent ||
            this.hasMeaningfulContent(this.currentSolution.description));
    }
    get previewViewCount(): number {
        return [
            this.hasLatestWork,
            this.hasTeamDraft,
            this.hasCompiledContent,
        ].filter(Boolean).length;
    }
    get isDraftBehindSteps(): boolean {
        const stepsUpdatedAt = this.timestampMillis(this.currentSolution.stepsUpdatedAt);
        const reviewedAgainstStepsAt = this.timestampMillis(this.currentSolution.strategyReviewReviewedAgainstStepsAt);
        const draftUpdatedAt = reviewedAgainstStepsAt ||
            this.timestampMillis(this.currentSolution.draftUpdatedAt);
        return (this.currentSolution.strategyReviewSyncStatus === 'attention' ||
            stepsUpdatedAt > 0 &&
                draftUpdatedAt > 0 &&
                stepsUpdatedAt > draftUpdatedAt);
    }
    get isPublishedSnapshotBehind(): boolean {
        if (!this.isInDevelopment)
            return false;
        const publishedAt = this.timestampMillis(this.currentSolution.publishedContentUpdatedAt);
        const latestSourceAt = Math.max(this.timestampMillis(this.currentSolution.stepsUpdatedAt), this.timestampMillis(this.currentSolution.draftUpdatedAt));
        return publishedAt > 0 && latestSourceAt > publishedAt;
    }
    selectPreviewView(view: SolutionPreviewContentView): void {
        if ((view === 'latest' && !this.hasLatestWork) ||
            (view === 'draft' && !this.hasTeamDraft) ||
            (view === 'published' && !this.hasCompiledContent)) {
            return;
        }
        this.activePreviewView = view;
        this.solutionTranslationErrorKey = '';
        this.refreshReader();
    }
    get contentTargetLanguage(): ContentTranslationLanguage {
        const language = String(this.translate.currentLang || this.translate.defaultLang || 'en').toLowerCase();
        return language.startsWith('fr') ? 'fr' : 'en';
    }
    get contentTargetLanguageName(): string {
        return this.translate.instant(`solutionPreview.translation.languages.${this.contentTargetLanguage}`);
    }
    get activeSolutionSourceLanguage(): SupportedContentLanguage | null {
        return (normalizeSupportedContentLanguage(this.activeSolutionTranslation?.sourceLanguage) ||
            this.detectedSolutionLanguages.get(this.activePreviewView) ||
            null);
    }
    get shouldOfferSolutionTranslation(): boolean {
        return shouldOfferContentTranslation(this.activeSolutionSourceLanguage, this.contentTargetLanguage, this.isSolutionAlreadyInTargetLanguage);
    }
    get activeSolutionTranslation(): CommunityContentTranslation | undefined {
        return this.solutionTranslations.get(this.activeSolutionTranslationKey);
    }
    get isShowingSolutionTranslation(): boolean {
        const result = this.activeSolutionTranslation;
        return (!!result &&
            !result.alreadyInTargetLanguage &&
            !this.solutionOriginalKeys.has(this.activeSolutionTranslationKey));
    }
    get isSolutionAlreadyInTargetLanguage(): boolean {
        return !!this.activeSolutionTranslation?.alreadyInTargetLanguage;
    }
    get translatedSourceLanguageName(): string {
        const sourceLanguage = this.activeSolutionTranslation?.sourceLanguage;
        if (!sourceLanguage)
            return '';
        const key = `solutionPreview.translation.languages.${sourceLanguage}`;
        const translated = this.translate.instant(key);
        return translated === key ? sourceLanguage.toUpperCase() : translated;
    }
    get displayedOriginalLanguageName(): string {
        return (this.translatedSourceLanguageName ||
            this.translate.instant('solutionPreview.translation.original'));
    }
    async translateActiveSolutionView(): Promise<void> {
        if (!this.currentUser.uid) {
            this.signInToTranslate();
            return;
        }
        const translationKey = this.activeSolutionTranslationKey;
        const existing = this.solutionTranslations.get(translationKey);
        if (existing) {
            this.solutionOriginalKeys.delete(translationKey);
            this.refreshReader();
            return;
        }
        if (this.solutionTranslationLoading)
            return;
        this.solutionTranslationLoading = true;
        this.solutionTranslationErrorKey = '';
        const generation = this.generation, signature = this.contentSignature;
        try {
            const callable = this.fns.httpsCallable('translateCommunityContent');
            const result = (await firstValueFrom(callable({
                solutionId: this.solutionId,
                contentType: 'solution',
                view: this.activePreviewView,
                targetLanguage: this.contentTargetLanguage,
            }).pipe(timeout(60000), takeUntil(this.routeCancel$), takeUntil(this.destroy$)))) as CommunityContentTranslation;
            if (generation !== this.generation || signature !== this.contentSignature || this.destroyed)
                return;
            this.solutionTranslations.set(translationKey, result);
            if (result.alreadyInTargetLanguage) {
                this.solutionOriginalKeys.add(translationKey);
            }
            else {
                this.solutionOriginalKeys.delete(translationKey);
            }
            this.refreshReader();
        }
        catch (error: any) {
            if (generation === this.generation && signature === this.contentSignature)
                this.solutionTranslationErrorKey = this.translationErrorKey(error);
        }
        finally {
            if (generation === this.generation)
                this.solutionTranslationLoading = false;
        }
    }
    showOriginalSolution(): void {
        this.solutionOriginalKeys.add(this.activeSolutionTranslationKey);
        this.refreshReader();
    }
    showTranslatedSolution(): void {
        this.solutionOriginalKeys.delete(this.activeSolutionTranslationKey);
        this.refreshReader();
    }
    displayedSolutionTitle(): string {
        return this.solutionTranslatedValue('title', String(this.currentSolution.title || ''));
    }
    displayedSolutionDescription(): string {
        return this.solutionTranslatedValue('description', String(this.currentSolution.description || ''));
    }
    displayedAnswerContent(answer: SolutionPreviewAnswer): string {
        return this.solutionTranslatedValue(`answer:${answer.key}`, answer.content);
    }
    displayedNarrativeContent(view: 'draft' | 'published'): string {
        const original = view === 'draft'
            ? this.currentSolution.strategyReview
            : this.currentSolution.content;
        return this.solutionTranslatedValue(view, String(original || ''));
    }
    commentTranslationState(comment: any, index: number): CommentTranslationState | undefined {
        return this.commentTranslationStates.get(this.commentTranslationKey(comment, index));
    }
    displayedCommentContent(comment: any, index: number): string {
        const state = this.commentTranslationState(comment, index);
        if (state?.result &&
            !state.result.alreadyInTargetLanguage &&
            !state.showOriginal) {
            return state.result.translations['comment'] || comment.content || '';
        }
        return String(comment?.content || '');
    }
    async translateComment(comment: any, index: number): Promise<void> {
        const key = this.commentTranslationKey(comment, index);
        const existing = this.commentTranslationStates.get(key);
        if (existing?.result) {
            existing.showOriginal = false;
            existing.errorKey = '';
            return;
        }
        if (existing?.loading)
            return;
        const state: CommentTranslationState = {
            loading: true,
            showOriginal: false,
            errorKey: '',
        };
        this.commentTranslationStates.set(key, state);
        try {
            const callable = this.fns.httpsCallable('translateCommunityContent');
            const result = (await firstValueFrom(callable({
                solutionId: this.solutionId,
                contentType: 'comment',
                commentId: String(comment?.messageId || ''),
                legacyCommentIndex: comment?.messageId ? null : index,
                targetLanguage: this.contentTargetLanguage,
            }).pipe(timeout(60000), takeUntil(this.routeCancel$), takeUntil(this.destroy$)))) as CommunityContentTranslation;
            state.result = result;
            state.showOriginal = result.alreadyInTargetLanguage;
        }
        catch (error: any) {
            console.error('Unable to translate comment', error);
            state.errorKey = this.translationErrorKey(error);
        }
        finally {
            state.loading = false;
        }
    }
    toggleCommentOriginal(comment: any, index: number): void {
        const state = this.commentTranslationState(comment, index);
        if (!state?.result)
            return;
        state.showOriginal = !state.showOriginal;
    }
    commentIsTranslated(comment: any, index: number): boolean {
        const state = this.commentTranslationState(comment, index);
        return (!!state?.result &&
            !state.result.alreadyInTargetLanguage &&
            !state.showOriginal);
    }
    commentIsAlreadyInTargetLanguage(comment: any, index: number): boolean {
        return !!this.commentTranslationState(comment, index)?.result
            ?.alreadyInTargetLanguage;
    }
    private get activeSolutionTranslationKey(): string {
        return `${this.activePreviewView}:${this.contentTargetLanguage}`;
    }
    private solutionTranslatedValue(key: string, original: string): string {
        if (!this.isShowingSolutionTranslation)
            return original;
        return this.activeSolutionTranslation?.translations[key] || original;
    }
    private commentTranslationKey(comment: any, index: number): string {
        return `${String(comment?.messageId || `legacy-${index}`)}:${this.contentTargetLanguage}`;
    }
    private translationErrorKey(error: any): string {
        const code = String(error?.code || error?.details?.code || '');
        if (code.includes('resource-exhausted')) {
            return 'solutionPreview.translation.errors.limit';
        }
        if (code.includes('aborted')) {
            return 'solutionPreview.translation.errors.inProgress';
        }
        if (code.includes('permission-denied')) {
            return 'solutionPreview.translation.errors.access';
        }
        return 'solutionPreview.translation.errors.unavailable';
    }
    private watchCommunityComments(): void {
        const generation = this.generation;
        this.communityCommentsSub = this.solution.watchCommunityComments(this.solutionId).pipe(takeUntil(this.destroy$)).subscribe({
            next: rows => { if (generation !== this.generation)
                return; this.communityRows = rows; this.updateComments(); }, error: () => { }
        });
    }
    private solutionMemberEmails(): string[] { return solutionParticipantEmails(this.currentSolution.participants); }
    private refreshPreviewContentModel(): void {
        const status = this.currentSolution.status || {};
        this.developmentSections = SOLUTION_STEP_SECTIONS.map((section) => ({
            step: section.step,
            title: this.translate.instant(section.titleKey),
            description: this.translate.instant(section.descriptionKey),
            icon: section.icon,
            total: section.questions.length,
            answers: section.questions
                .map((question) => ({
                key: question.key,
                label: this.translate.instant(question.labelKey),
                content: String(status[question.key] || ''),
            }))
                .filter((answer) => this.hasMeaningfulContent(answer.content)),
        })).filter((section) => section.answers.length > 0);
        this.refreshDetectedSolutionLanguages();
        const solutionKey = String(this.currentSolution.solutionId || this.solutionId || '');
        if (this.previewViewSolutionId !== solutionKey) {
            this.previewViewSolutionId = solutionKey;
            this.activePreviewView = this.defaultPreviewView();
            this.refreshReader();
            return;
        }
        if ((this.activePreviewView === 'latest' && !this.hasLatestWork) ||
            (this.activePreviewView === 'draft' && !this.hasTeamDraft) ||
            (this.activePreviewView === 'published' && !this.hasCompiledContent)) {
            this.activePreviewView = this.defaultPreviewView();
        }
        this.refreshReader();
    }
    private refreshReader(): void {
        let html = '';
        if (this.activePreviewView === 'draft' && this.hasTeamDraft)
            html = this.asRichText(this.displayedNarrativeContent('draft'));
        else if (this.activePreviewView === 'published' && this.hasCompiledContent)
            html = this.asRichText(this.displayedNarrativeContent('published'));
        else if (this.hasLatestWork) {
            const overview = this.displayedSolutionDescription();
            if (this.hasMeaningfulContent(overview))
                html = `<section class="reader-brief"><h2>${this.escapeText(this.translate.instant('solutionPreview.content.labels.overview'))}</h2>${this.asRichText(overview)}</section>`;
            html += this.developmentSections.map(section => `<section><h2>${this.escapeText(section.title)}</h2><p class="preview-section-description">${this.escapeText(section.description)} · ${this.escapeText(this.translate.instant('solutionPreview.content.answered', { answered: section.answers.length, total: section.total }))}</p>${section.answers.map(answer => `<h3>${this.escapeText(answer.label)}</h3>${this.asRichText(this.displayedAnswerContent(answer))}`).join('')}</section>`).join('');
        }
        else {
            const overview = this.displayedSolutionDescription();
            if (this.hasMeaningfulContent(overview))
                html = `<section class="reader-brief"><h2>${this.escapeText(this.translate.instant('solutionPreview.content.labels.overview'))}</h2>${this.asRichText(overview)}</section>`;
        }
        this.layout.setContent(html);
        if (this.activePreviewView === 'latest' && this.hasLatestWork)
            this.layout.method = this.developmentSections.map(section => ({ kind: `step-${section.step}`, label: `${section.step}. ${section.title}`, target: this.layout.reading.headings.find(h => h.title === section.title)?.id }));
        if (this.currentSolution.solutionId)
            this.document.title = `${this.displayedSolutionTitle() || 'Community solution'} · Global Solutions Lab`;
    }
    private escapeText(value: string): string { const el = this.document.createElement('span'); el.textContent = value; return el.innerHTML; }
    private asRichText(value: string): string {
        if (/<[a-z][^>]*>/i.test(value))
            return value;
        return value.split(/\n\s*\n/).filter(p => p.trim()).map(p => `<p>${this.escapeText(p).replace(/\n/g, '<br>')}</p>`).join('');
    }
    get subtitle(): string { const source = this.displayedSolutionDescription(); if (source !== this.subtitleSource) {
        this.subtitleSource = source;
        const el = this.document.createElement('template');
        el.innerHTML = source;
        this.subtitleValue = (el.content.textContent || '').trim();
    } return this.subtitleValue; }
    get coverUrl(): string { return typeof this.currentSolution.image === 'string' ? this.currentSolution.image.trim() : ''; }
    get participantCount(): number { return this.isLoggedIn ? this.participants.length : this.count(this.currentSolution.publicDesignerCount); }
    participantInitials(member: {
        name: string;
        user: User | null;
    }): string { return member.user ? this.getCommentAuthorInitials(member.user) : '·'; }
    trackParticipant(_index: number, member: {
        email: string;
    }): string { return member.email; }
    trackComment(index: number, comment: any): string { return comment.messageId || `${comment.authorId || ''}:${comment.date || ''}:${index}`; }
    hideAvatar(event: Event): void { (event.target as HTMLImageElement).hidden = true; }
    toggleTheme(): void { this.data.setTheme(this.readerTheme === 'light' ? 'dark' : 'light'); }
    count(value: unknown): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0; }
    get liked(): boolean { return Boolean(this.currentUser.uid && Array.isArray(this.currentSolution.likes) && this.currentSolution.likes.includes(this.currentUser.uid)); }
    get evaluationScore(): number | null { const value = Number.parseFloat(this.currentSolution.evaluationSummary?.average || ''); return Number.isFinite(value) && value >= 0 && value <= 10 ? value : null; }
    private readGoals(input: unknown): {
        number: number;
        label: string;
        color: string;
    }[] {
        const colors = ['#E5243B', '#DDA63A', '#4C9F38', '#C5192D', '#FF3A21', '#26BDE2', '#FCC30B', '#A21942', '#FD6925', '#DD1367', '#FD9D24', '#BF8B2E', '#3F7E44', '#0A97D9', '#56C02B', '#00689D', '#19486A'];
        const goals = new Map<number, {
            number: number;
            label: string;
            color: string;
        }>();
        if (Array.isArray(input))
            for (const item of input) {
                const match = String(item).match(/^(?:SDG\s*)?(\d{1,2})\b\s*(.*)/i);
                if (!match)
                    continue;
                const number = Number(match[1]);
                if (number < 1 || number > 17)
                    continue;
                goals.set(number, { number, label: match[2].trim() || `Goal ${number}`, color: colors[number - 1] });
            }
        return [...goals.values()];
    }
    closeParticipants(): void { this.participantDetails?.nativeElement.removeAttribute('open'); }
    @HostListener('document:click', ['$event'])
    dismissParticipants(event: MouseEvent): void { const details = this.participantDetails?.nativeElement; if (details?.open && !details.contains(event.target as Node))
        this.closeParticipants(); }
    closeParticipantsOnEscape(event: Event): void { if (!this.participantDetails?.nativeElement.open)
        return; event.preventDefault(); event.stopPropagation(); this.closeParticipants(); this.participantDetails.nativeElement.querySelector('summary')?.focus(); }
    openDialog(mode: typeof this.previewDialog): void { this.previewDialog = mode; this.actionError = ''; if (this.oldOverflow === null)
        this.oldOverflow = this.document.body.style.overflow; this.document.body.style.overflow = 'hidden'; this.actionDialog?.nativeElement.showModal(); }
    dialogClosed(): void { this.previewDialog = null; if (this.oldOverflow !== null)
        this.document.body.style.overflow = this.oldOverflow; this.oldOverflow = null; }
    closeDialog(): void { if (this.actionBusy)
        return; this.actionDialog?.nativeElement.close(); this.dialogClosed(); }
    cancelDialog(event: Event): void { if (this.actionBusy)
        event.preventDefault();
    else
        this.dialogClosed(); }
    backdropClick(event: MouseEvent): void { const dialog = this.actionDialog?.nativeElement; if (event.target !== dialog || !dialog)
        return; const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
        this.closeDialog(); }
    jumpTo(id: string, event?: Event): void { this.closeDialog(); this.layout.jumpTo(id, event); }
    get shareUrl(): string { return `${this.document.location.origin}/solution-preview/${encodeURIComponent(this.solutionId)}`; }
    async confirmAction(): Promise<void> {
        if (this.actionBusy)
            return;
        const mode = this.previewDialog, generation = this.generation, id = this.solutionId;
        if (!this.isLoggedIn || !this.isContributorOfThisSolution || (mode === 'delete' && !this.iscreatorOfThisSolution)) {
            this.actionError = 'You no longer have permission to make this change.';
            return;
        }
        this.actionBusy = true;
        this.actionError = '';
        try {
            if (mode === 'delete') {
                await this.solution.deleteSolution(id);
                if (generation === this.generation)
                    void this.router.navigateByUrl(this.returnTo);
            }
            else if (mode === 'edit') {
                await this.solution.editSolutionAfterInitialSubmission(id, { ...this.currentSolution, evaluators: (this.currentSolution.evaluators || []).map(e => ({ ...e, evaluated: 'false' })) });
                if (generation === this.generation)
                    void this.router.navigate(['/dashboard', id]);
            }
            else if (mode === 'submit') {
                await this.solution.submitSolution(id);
                if (generation === this.generation) {
                    this.sendRequestForEvaluation();
                    void this.router.navigate(['/solution-view', id]);
                }
            }
            if (generation === this.generation) {
                this.actionBusy = false;
                this.closeDialog();
            }
        }
        catch {
            if (generation === this.generation)
                this.actionError = 'This could not be saved. Please try again.';
        }
        finally {
            if (generation === this.generation)
                this.actionBusy = false;
        }
    }
    private refreshDetectedSolutionLanguages(): void {
        const title = this.currentSolution.title;
        const description = this.currentSolution.description;
        const status = this.currentSolution.status || {};
        const latestAnswers = SOLUTION_STEP_SECTIONS.flatMap((section) => section.questions.map((question) => status[question.key]));
        const publishedContent = this.currentSolution.content;
        this.detectedSolutionLanguages.set('latest', detectSupportedContentLanguage([title, description, ...latestAnswers]));
        this.detectedSolutionLanguages.set('draft', detectSupportedContentLanguage([
            title,
            this.currentSolution.strategyReview,
        ]));
        this.detectedSolutionLanguages.set('published', detectSupportedContentLanguage([
            title,
            this.hasMeaningfulContent(publishedContent)
                ? publishedContent
                : description,
        ]));
    }
    private defaultPreviewView(): SolutionPreviewContentView {
        if (!this.isInDevelopment && this.hasCompiledContent) {
            return 'published';
        }
        if (this.hasLatestWork) {
            return 'latest';
        }
        if (this.hasTeamDraft) {
            return 'draft';
        }
        return 'published';
    }
    private hasMeaningfulContent(value: unknown): boolean {
        const raw = String(value || '');
        if (/<(?:img|video|audio|iframe|table)\b/i.test(raw)) {
            return true;
        }
        return raw
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;|&#160;/gi, ' ')
            .replace(/\u00a0/g, ' ')
            .trim().length > 0;
    }
    private timestampMillis(value: any): number {
        const direct = value?.toMillis?.();
        if (Number.isFinite(direct))
            return Number(direct);
        const date = value?.toDate?.() || (value ? new Date(value) : null);
        const millis = date?.getTime?.();
        return Number.isFinite(millis) ? Number(millis) : 0;
    }
    async addLike(): Promise<void> {
        if (!this.currentUser.uid) {
            this.redirectToLogin(false);
            return;
        }
        if (this.likePending)
            return;
        const generation = this.generation, wasLiked = this.liked, likes = Array.isArray(this.currentSolution.likes) ? this.currentSolution.likes : [];
        const snapshot = { ...this.currentSolution, numLike: String(this.count(this.currentSolution.numLike)), likes: wasLiked ? likes.filter(uid => uid !== this.currentUser.uid) : [...likes, this.currentUser.uid] };
        this.likePending = true;
        this.shareNotice = '';
        try {
            await (wasLiked ? this.solution.removeLikes(snapshot) : this.solution.addLikes(snapshot));
        }
        catch {
            if (generation === this.generation)
                this.shareNotice = 'Could not update your like. Please try again.';
        }
        finally {
            if (generation === this.generation)
                this.likePending = false;
        }
    }
    share(social: string): void {
        const url = encodeURIComponent(this.shareUrl), title = encodeURIComponent(this.displayedSolutionTitle() || 'Global Solutions Lab solution');
        const destinations: Record<string, string> = { facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`, twitter: `https://twitter.com/intent/tweet?url=${url}&text=${title}`, linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`, email: `mailto:?subject=${title}&body=${url}` };
        if (!destinations[social])
            return;
        this.document.defaultView?.open(destinations[social], '_blank', 'noopener,noreferrer');
        if (this.isLoggedIn)
            void this.solution.addNumShare({ ...this.currentSolution, numShare: String(this.count(this.currentSolution.numShare)) }).catch(() => { });
    }
    async copyToClipboard(): Promise<void> {
        const generation = this.generation, snapshot = { ...this.currentSolution, numShare: String(this.count(this.currentSolution.numShare)) };
        try {
            const clipboard = this.document.defaultView?.navigator.clipboard;
            if (!clipboard)
                throw new Error('Clipboard unavailable');
            await clipboard.writeText(this.shareUrl);
            if (generation !== this.generation || this.destroyed)
                return;
            this.shareNotice = 'Link copied.';
            if (this.isLoggedIn)
                void this.solution.addNumShare(snapshot).catch(() => { });
        }
        catch {
            if (generation !== this.generation || this.destroyed)
                return;
            this.shareNotice = 'Copy the link from your browser’s address bar.';
        }
    }
    async addComment(): Promise<void> {
        if (!this.currentUser.uid) {
            this.signInToComment();
            return;
        }
        const content = String(this.comment || '').trim();
        if (!content || this.commentSaving)
            return;
        const generation = this.generation;
        this.commentSaving = true;
        this.commentError = '';
        this.commentSuccess = '';
        try {
            await this.solution.addCommunityComment(this.solutionId, content);
            if (generation !== this.generation || this.destroyed)
                return;
            this.comment = '';
            this.commentSuccess = 'Your comment was shared with the solution team.';
            clearTimeout(this.feedbackTimer);
            this.feedbackTimer = setTimeout(() => this.commentSuccess = '', 3500);
        }
        catch {
            if (generation === this.generation)
                this.commentError = 'Your comment could not be shared. Please try again.';
        }
        finally {
            if (generation === this.generation)
                this.commentSaving = false;
        }
    }
    sendRequestForEvaluation() {
        const solutionEvaluationInvite = this.fns.httpsCallable('solutionEvaluationInvite');
        const designerNames = this.teamMembers
            .map((member) => `${member.firstName || ''} ${member.lastName || ''}`.trim())
            .filter(Boolean);
        const designerAttribution = designerNames.length
            ? designerNames.join(', ')
            : 'Solution team';
        // remove duplicate in evaluators
        const evaluatorSet = new Set();
        this.evaluators = this.evaluators.filter((evaluator) => {
            const duplicate = evaluatorSet.has(evaluator.name);
            evaluatorSet.add(evaluator.name);
            return !duplicate;
        });
        this.evaluators.forEach((evaluator) => {
            const emailData = {
                email: evaluator.name,
                subject: `You have been invited to evaluate the Global Solutions Lab solution: ...`,
                title: this.currentSolution.title,
                description: `${this.currentSolution.title} by ${designerAttribution}`,
                path: `https://newworld-game.org/problem-feedback/${this.currentSolution.solutionId}`,
                // Include any other data required by your Cloud Function
            };
            solutionEvaluationInvite(emailData).subscribe((result) => {
                console.log('Email sent:', result);
            }, (error) => {
                console.error('Error sending email:', error);
            });
        });
    }
    async generatePdfFromHtml(): Promise<void> {
        if (this.isLoading || !this.isContributorOfThisSolution)
            return;
        this.isLoading = true;
        this.exportError = '';
        const generation = this.generation;
        const title = this.displayedSolutionTitle() || 'Community solution';
        const html = this.sanitizer.sanitize(SecurityContext.HTML, this.layout.reading.html) || '';
        const names = this.teamMembers.map(u => `${u.firstName || ''} ${u.lastName || ''}`.trim()).filter(Boolean);
        let container: HTMLDivElement | undefined;
        try {
            const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
            if (generation !== this.generation || this.destroyed)
                return;
            container = this.document.createElement('div');
            Object.assign(container.style, { position: 'absolute', left: '-9999px', width: '680px', padding: '28px', background: '#fff', color: '#17171b', fontFamily: 'Georgia,serif', fontSize: '18px', lineHeight: '1.6', overflowWrap: 'anywhere' });
            const logo = this.document.createElement('img');
            logo.src = '/assets/img/gsl-logo.png';
            logo.width = 64;
            logo.height = 64;
            container.append(logo);
            const heading = this.document.createElement('h1');
            heading.textContent = title;
            container.append(heading);
            const byline = this.document.createElement('p');
            byline.textContent = names.join(', ') || this.currentSolution.authorName || 'Solution team';
            container.append(byline);
            const body = this.document.createElement('div');
            body.innerHTML = html;
            for (const img of Array.from(body.querySelectorAll('img'))) {
                img.crossOrigin = 'anonymous';
                img.loading = 'eager';
                img.style.maxWidth = '100%';
                img.style.height = 'auto';
            }
            container.append(body);
            this.document.body.append(container);
            await Promise.all(Array.from(container.querySelectorAll('img')).map(img => new Promise<void>(resolve => {
                if (img.complete) {
                    resolve();
                    return;
                }
                const timer = setTimeout(resolve, 8000);
                const done = () => { clearTimeout(timer); resolve(); };
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
            })));
            if (generation !== this.generation || this.destroyed)
                return;
            const canvas = await html2canvas(container, { scale: 2, useCORS: true, imageTimeout: 8000 });
            if (generation !== this.generation || this.destroyed)
                return;
            const pdf = new jsPDF('p', 'pt', 'letter'), margin = 40, width = pdf.internal.pageSize.getWidth() - margin * 2, height = pdf.internal.pageSize.getHeight() - margin * 2;
            const scale = width / canvas.width, sliceHeight = Math.floor(height / scale);
            for (let y = 0, page = 0; y < canvas.height; y += sliceHeight, page++) {
                const slice = this.document.createElement('canvas');
                slice.width = canvas.width;
                slice.height = Math.min(sliceHeight, canvas.height - y);
                slice.getContext('2d')?.drawImage(canvas, 0, y, slice.width, slice.height, 0, 0, slice.width, slice.height);
                if (page)
                    pdf.addPage();
                pdf.addImage(slice.toDataURL('image/png'), 'PNG', margin, margin, width, slice.height * scale);
            }
            pdf.save(`${title.replace(/[^a-z0-9 -]/gi, '').trim().slice(0, 100) || 'solution'}.pdf`);
        }
        catch {
            if (generation === this.generation)
                this.exportError = 'The PDF could not be prepared. Please try again.';
        }
        finally {
            container?.remove();
            if (generation === this.generation)
                this.isLoading = false;
        }
    }
}
