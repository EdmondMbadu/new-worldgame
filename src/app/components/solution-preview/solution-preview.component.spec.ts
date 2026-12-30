import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, RouterModule } from '@angular/router';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { SolutionService } from 'src/app/services/solution.service';
import { TimeService } from 'src/app/services/time.service';
import { SolutionPreviewComponent } from './solution-preview.component';
import { NavbarModule } from 'src/app/shared/navbar.module';
import { NavbarComponent } from '../navbar/navbar.component';
import { ChallengesService } from 'src/app/services/challenges.service';
import { SchoolService } from 'src/app/services/school.service';
import { LanguageService } from 'src/app/services/language.service';
import { DiscussionNotificationsService } from 'src/app/services/discussion-notifications.service';
import { DirectMessageService } from 'src/app/services/direct-message.service';
import { SiteSettingsService } from 'src/app/services/site-settings.service';
describe('SolutionPreviewComponent reader', () => {
    let fixture: ComponentFixture<SolutionPreviewComponent>;
    let component: SolutionPreviewComponent;
    let params: BehaviorSubject<any>;
    let query: BehaviorSubject<any>;
    let authUser: BehaviorSubject<any>;
    let rows: Map<string, Subject<any[]>>;
    let service: any;
    let auth: any;
    let callable: jasmine.Spy;
    let community: Subject<any[]>;
    const report = (id = 'a', overrides = {}) => ({ solutionId: id, title: `Report ${id}`, authorName: 'Author', authorAccountId: 'owner', finished: 'false', description: 'A better future.', status: { 'S1-A': '<p>The current problem.</p>', 'S2-A': '<p>The preferred future.</p>' }, strategyReview: '<h2>Problem State</h2><p>The team draft.</p><h2>Strategy</h2><p>A draft approach.</p>', content: '<h2>Problem State</h2><p>The published report.</p><h2>Implementation</h2><p>The plan.</p>', comments: [], ...overrides });
    const emit = async (id: string, value: any[]) => { rows.get(id)!.next(value); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    beforeEach(async () => {
        params = new BehaviorSubject(convertToParamMap({ id: 'a' }));
        query = new BehaviorSubject(convertToParamMap({ returnTo: '/home?tab=discover' }));
        authUser = new BehaviorSubject({ uid: 'reader', email: 'reader@example.com', firstName: 'Reader' });
        rows = new Map();
        community = new Subject();
        callable = jasmine.createSpy().and.returnValue(of({}));
        service = {
            getSolutionForNonAuthenticatedUser: jasmine.createSpy().and.callFake((id: string) => { if (!rows.has(id))
                rows.set(id, new Subject()); return rows.get(id); }),
            getPublicCommunitySolutionPreview: jasmine.createSpy().and.resolveTo(null), watchCommunityComments: jasmine.createSpy().and.callFake(() => community), addCommunityComment: jasmine.createSpy().and.resolveTo({ messageId: 'new' }), submitSolution: jasmine.createSpy().and.resolveTo(),
            addLikes: jasmine.createSpy().and.resolveTo(), removeLikes: jasmine.createSpy().and.resolveTo(), addNumShare: jasmine.createSpy().and.resolveTo(),
            addCommentToSolution: jasmine.createSpy().and.resolveTo(), deleteSolution: jasmine.createSpy().and.resolveTo(), editSolutionAfterInitialSubmission: jasmine.createSpy().and.resolveTo(), submitSolutionForPublication: jasmine.createSpy().and.resolveTo(),
        };
        auth = { user$: authUser, setRedirectUrl: jasmine.createSpy(), getAUser: jasmine.createSpy().and.returnValue(of(null)), getUserFromEmail: jasmine.createSpy().and.returnValue(of([])) };
        authUser.subscribe(user => auth.currentUser = user || {});
        const theme = new BehaviorSubject('light');
        await TestBed.configureTestingModule({ declarations: [SolutionPreviewComponent], imports: [CommonModule, FormsModule, RouterModule, NavbarModule, TranslateModule.forRoot()], providers: [
                provideRouter([]), { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query, snapshot: { fragment: null, get queryParamMap() { return query.value; } } } },
                { provide: AuthService, useValue: auth }, { provide: SolutionService, useValue: service },
                { provide: DataService, useValue: { currentTheme: theme, setTheme: (t: string) => theme.next(t) } },
                { provide: TimeService, useValue: { timeAgo: () => 'December 4, 2026', todaysDate: () => '12-4-2026-10-0-0' } },
                { provide: AngularFireFunctions, useValue: { httpsCallable: () => callable } },
                { provide: ChallengesService, useValue: { getAllChallengePagesByThisUser: () => of([]), getAllChallengesWhereUserIsParticipant: () => of([]) } },
                { provide: SchoolService, useValue: { getPendingInvitesForEmail: () => of([]) } },
                { provide: LanguageService, useValue: { getLanguageOptions: () => [], currentLanguage: 'en', languageChanges$: new Subject() } },
                { provide: DiscussionNotificationsService, useValue: { watchUnreadCount: () => of(0) } },
                { provide: DirectMessageService, useValue: { watchUnreadCount: () => of(0) } },
                { provide: SiteSettingsService, useValue: { watchGsl2026BannerConfig: () => of({ enabled: false }) } },
            ] }).compileComponents();
        const translations = TestBed.inject(TranslateService);
        translations.setTranslation('en', { solutionPreview: { steps: { step1: { title: 'Understanding the problem', description: 'The challenge.' }, step2: { title: 'Defining the preferred future', description: 'The goal.' }, step3: { title: 'Designing the solution', description: 'The approach.' }, step4: { title: 'Planning implementation', description: 'The plan.' } }, content: { labels: { overview: 'Solution overview' } } } });
        translations.use('en');
        fixture = TestBed.createComponent(SolutionPreviewComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });
    afterEach(() => { fixture.destroy(); });
    it('uses the reader shell, one logo and one page title', async () => {
        await emit('a', [report()]);
        expect(fixture.nativeElement.querySelector('.solution-reader')).not.toBeNull();
        expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(1);
        expect(fixture.nativeElement.querySelectorAll('img[alt="Global Solutions Lab"]').length).toBe(1);
        expect(component.activePreviewView).toBe('latest');
        for (const heading of component.layout.reading.headings)
            expect(fixture.nativeElement.querySelector('#' + heading.id)).not.toBeNull();
        expect(component.returnTo).toBe('/home?tab=discover');
    });
    it('switches latest work, team draft and published content without losing any source', async () => {
        await emit('a', [report()]);
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('current problem');
        component.selectPreviewView('draft');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('team draft');
        component.selectPreviewView('published');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('published report');
        component.selectPreviewView('latest');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('preferred future');
        expect(component.currentSolution.strategyReview).toContain('team draft');
    });
    it('preserves report DOM and community comments across live metadata updates', async () => {
        await emit('a', [report()]);
        const title = fixture.nativeElement.querySelector('.reader-prose h2');
        community.next([{ messageId: 'community-1', authorName: 'Guest', content: 'A useful question.' }]);
        fixture.detectChanges();
        await fixture.whenStable();
        await emit('a', [report('a', { numLike: '4' })]);
        expect(fixture.nativeElement.querySelector('.reader-prose h2')).toBe(title);
        expect(component.comments.length).toBe(1);
        expect(service.watchCommunityComments).toHaveBeenCalledTimes(1);
    });
    it('uses the public preview endpoint for guests and keeps profile queries private', async () => {
        service.getPublicCommunitySolutionPreview.and.resolveTo(report('a', { publicDesignerCount: 4 }));
        authUser.next(null);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(service.getPublicCommunitySolutionPreview).toHaveBeenCalledWith('a');
        expect(component.participantCount).toBe(4);
        expect(fixture.nativeElement.querySelector('app-navbar')).toBeNull();
        expect(component.isContributorOfThisSolution).toBeFalse();
        expect(auth.getUserFromEmail).not.toHaveBeenCalled();
    });
    it('ignores late public responses after navigating to another solution', async () => {
        let resolveA!: (value: any) => void;
        service.getPublicCommunitySolutionPreview.and.callFake((id: string) => id === 'a' ? new Promise(resolve => resolveA = resolve) : Promise.resolve(report('b')));
        authUser.next(null);
        params.next(convertToParamMap({ id: 'b' }));
        fixture.detectChanges();
        await fixture.whenStable();
        resolveA(report('a'));
        await fixture.whenStable();
        fixture.detectChanges();
        expect(component.currentSolution.title).toBe('Report b');
    });
    it('requires admin verification as well as contributor status to show management', async () => {
        authUser.next({uid:'owner',email:'owner@example.com'});
        await emit('a',[report()]);
        expect(component.iscreatorOfThisSolution).toBeTrue();
        expect(fixture.nativeElement.querySelector('.reader-manage')).toBeNull();
        callable.and.returnValue(of({allowed:true}));
        authUser.next({uid:'owner',email:'owner@example.com',role:'admin'});
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-manage')).toBeTruthy();
        authUser.next({uid:'owner',email:'owner@example.com'});
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-manage')).toBeNull();
    });
    it('cancels prior authenticated subscriptions and resets permissions on navigation', async () => {
        authUser.next({ uid: 'owner', email: 'owner@example.com' });
        await emit('a', [report()]);
        expect(component.iscreatorOfThisSolution).toBeTrue();
        params.next(convertToParamMap({ id: 'b' }));
        fixture.detectChanges();
        expect(rows.get('a')!.observed).toBeFalse();
        expect(component.iscreatorOfThisSolution).toBeFalse();
        await emit('b', [report('b', { authorAccountId: 'other' })]);
        rows.get('a')!.next([report()]);
        expect(component.currentSolution.title).toBe('Report b');
    });
    it('keeps translation and original text reversible and invalidates stale translations', async () => {
        await emit('a', [report()]);
        component.selectPreviewView('draft');
        callable.and.returnValue(of({ translations: { title: 'Titre traduit', draft: '<h2>Problème</h2><p>Texte traduit.</p>' }, sourceLanguage: 'en', targetLanguage: 'fr', alreadyInTargetLanguage: false }));
        await component.translateActiveSolutionView();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('Texte traduit');
        component.showOriginalSolution();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('team draft');
        component.showTranslatedSolution();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('Texte traduit');
        await emit('a', [report('a', { strategyReview: '<h2>Problem</h2><p>A newer draft.</p>' })]);
        expect(component.activeSolutionTranslation).toBeUndefined();
        expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('newer draft');
    });
    it('does not apply a translation response to a different route', async () => {
        await emit('a', [report()]);
        const response = new Subject();
        callable.and.returnValue(response);
        const translation = component.translateActiveSolutionView();
        params.next(convertToParamMap({ id: 'b' }));
        await emit('b', [report('b')]);
        response.next({ translations: { title: 'Old translated title' }, sourceLanguage: 'en', targetLanguage: 'fr' });
        response.complete();
        await translation;
        expect(component.displayedSolutionTitle()).toBe('Report b');
        expect(component.solutionTranslationLoading).toBeFalse();
    });
    it('retains failed comment drafts and uses the community comment endpoint', async () => {
        await emit('a', [report()]);
        component.comment = 'A useful question.';
        service.addCommunityComment.and.rejectWith(new Error('denied'));
        await component.addComment();
        expect(service.addCommunityComment).toHaveBeenCalledWith('a', 'A useful question.');
        expect(component.comment).toBe('A useful question.');
        expect(component.commentError).toContain('could not be shared');
    });
    it('handles absent content, empty editor HTML, missing images and invalid dates', async () => {
        await emit('a', [report('a', { status: {}, content: '<p><br></p>', strategyReview: '', description: '', image: '', creationDate: 'invalid' })]);
        expect(component.layout.reading.hasContent).toBeFalse();
        expect(fixture.nativeElement.querySelector('.empty-report')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('.reader-cover')).toBeNull();
        expect(component.timeElapsed).not.toBe('Invalid Date');
    });
    it('sanitizes every content source and preserves imported anchor navigation', async () => {
        await emit('a', [report('a', { finished: 'true', content: '<h2 id="original">Problem State</h2><p>Safe.</p><script>alert(1)</script><img src="x" onerror="alert(2)"><h2>Strategy</h2><p>A plan.</p>' })]);
        const prose = fixture.nativeElement.querySelector('.reader-prose');
        expect(prose.querySelector('script')).toBeNull();
        expect(prose.innerHTML).not.toContain('onerror');
        expect(prose.querySelector('#original')).not.toBeNull();
        const link = fixture.nativeElement.querySelector('.reader-method a');
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        link.dispatchEvent(event);
        expect(event.defaultPrevented).toBeTrue();
    });
    it('handles unavailable reports and closes modal scroll locks', async () => {
        await emit('a', []);
        expect(fixture.nativeElement.querySelector('.reader-unavailable')).not.toBeNull();
        await emit('a', [report()]);
        component.openDialog('contents');
        fixture.detectChanges();
        expect(document.body.style.overflow).toBe('hidden');
        component.closeDialog();
        expect(document.body.style.overflow).not.toBe('hidden');
        component.shareSolution();
        const dialog = document.querySelector<HTMLDialogElement>('dialog.gsl-share')!;
        expect(dialog.open).toBeTrue();
        expect(dialog.querySelector('input')!.value).toBe('https://globalsolutionlab.com/share/solution-preview/a');
        dialog.close();
    });
    it('keeps participants at the top and forbids destructive actions for other readers', async () => {
        auth.getUserFromEmail.and.callFake((email: string) => of([{ uid: email, email, firstName: 'Team member' }]));
        await emit('a', [report('a', { participants: [{ name: 'one@example.com' }, { name: 'two@example.com' }] })]);
        expect(fixture.nativeElement.querySelector('.reader-heading .reader-participants')).not.toBeNull();
        component.previewDialog = 'delete';
        await component.confirmAction();
        expect(service.deleteSolution).not.toHaveBeenCalled();
    });
});
