import { CommonModule } from '@angular/common';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, RouterModule } from '@angular/router';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { SolutionService } from 'src/app/services/solution.service';
import { TimeService } from 'src/app/services/time.service';
import { SolutionViewComponent } from './solution-view.component';
import { NavbarModule } from 'src/app/shared/navbar.module';
import { NavbarComponent } from '../navbar/navbar.component';
import { ChallengesService } from 'src/app/services/challenges.service';
import { SchoolService } from 'src/app/services/school.service';
import { LanguageService } from 'src/app/services/language.service';
import { DiscussionNotificationsService } from 'src/app/services/discussion-notifications.service';
import { DirectMessageService } from 'src/app/services/direct-message.service';
import { SiteSettingsService } from 'src/app/services/site-settings.service';

describe('SolutionViewComponent reader', () => {
  let fixture: ComponentFixture<SolutionViewComponent>;
  let component: SolutionViewComponent;
  let params: BehaviorSubject<any>;
  let query: BehaviorSubject<any>;
  let authUser: BehaviorSubject<any>;
  let rows: Map<string, Subject<any>>;
  let service: any;
  let auth: any;
  const report = (id = 'a', overrides = {}) => ({solutionId:id,title:`Report ${id}`,content:'<h2>Problem State</h2><p>The problem.</p><h2>Preferred State</h2><p>The future.</p>',authorName:'Author',authorAccountId:'owner',comments:[],...overrides});
  const emit = async (id: string, value: any) => { fixture.detectChanges(); rows.get(id)!.next(value); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };

  const openAsGuest = async () => {
    authUser.next(null);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({id:'a'})); query = new BehaviorSubject(convertToParamMap({returnTo:'/home?tab=discover'}));
    authUser = new BehaviorSubject({uid:'reader',email:'reader@example.com',firstName:'Reader'}); rows = new Map();
    service = {
      getPublicCommunitySolutionPreview: jasmine.createSpy().and.resolveTo(report()),
      getSolution: jasmine.createSpy().and.callFake((id:string) => { if(!rows.has(id)) rows.set(id,new Subject());return rows.get(id); }),
      addLikes:jasmine.createSpy().and.resolveTo(),removeLikes:jasmine.createSpy().and.resolveTo(),addNumShare:jasmine.createSpy().and.resolveTo(),
      addCommentToSolution:jasmine.createSpy().and.resolveTo(),deleteSolution:jasmine.createSpy().and.resolveTo(),editSolutionAfterInitialSubmission:jasmine.createSpy().and.resolveTo(),submitSolutionForPublication:jasmine.createSpy().and.resolveTo(),
    };
    auth = {user$:authUser,getAUser:jasmine.createSpy().and.returnValue(of(null)),getUserFromEmail:jasmine.createSpy().and.returnValue(of([]))};
    authUser.subscribe(user => auth.currentUser = user || {});
    const theme = new BehaviorSubject('light');
    await TestBed.configureTestingModule({declarations:[SolutionViewComponent],imports:[CommonModule,FormsModule,RouterModule,NavbarModule,TranslateModule.forRoot()],providers:[
      provideRouter([]),{provide:ActivatedRoute,useValue:{paramMap:params,queryParamMap:query,snapshot:{fragment:null}}},
      {provide:AuthService,useValue:auth},{provide:SolutionService,useValue:service},
      {provide:DataService,useValue:{currentTheme:theme,setTheme:(t:string)=>theme.next(t)}},
      {provide:TimeService,useValue:{timeAgo:()=> 'December 4, 2026',todaysDate:()=> '12-4-2026-10-0-0'}},
      {provide:AngularFireFunctions,useValue:{httpsCallable:()=>()=>of({})}},
      {provide:ChallengesService,useValue:{getAllChallengePagesByThisUser:()=>of([]),getAllChallengesWhereUserIsParticipant:()=>of([])}},
      {provide:SchoolService,useValue:{getPendingInvitesForEmail:()=>of([])}},
      {provide:LanguageService,useValue:{getLanguageOptions:()=>[],currentLanguage:'en',languageChanges$:new Subject()}},
      {provide:DiscussionNotificationsService,useValue:{watchUnreadCount:()=>of(0)}},
      {provide:DirectMessageService,useValue:{watchUnreadCount:()=>of(0)}},
      {provide:SiteSettingsService,useValue:{watchGsl2026BannerConfig:()=>of({enabled:false})}},
    ]}).compileComponents();
    fixture = TestBed.createComponent(SolutionViewComponent);component=fixture.componentInstance;
  });
  afterEach(() => { fixture.destroy(); });
  it('moves the byline, profile and author badge together when ownership changes', async () => {
    const original = report('a', {
      authorEmail: 'first@example.com',
      participants: ['first@example.com', 'next@example.com'],
    });
    await emit('a', original);
    const credits = fixture.nativeElement.querySelector('.reader-credits');
    expect(credits.querySelector('.reader-byline a').getAttribute('href')).toBe('/user-profile/owner');
    await emit('a', { ...original, ownerName: 'Next Designer', ownerAccountId: 'next', ownerEmail: 'next@example.com' });
    const link = credits.querySelector('.reader-byline a');
    expect(link.textContent).toBe('Next Designer');
    expect(link.getAttribute('href')).toBe('/user-profile/next');
    expect(credits.querySelectorAll('.participant-name small').length).toBe(1);
    expect(credits.querySelector('.participant-name small').parentElement.textContent).toContain('Next Designer');
    expect(component.currentSolution.authorAccountId).toBe('owner');
  });
  it('does not link the new owner name to the old creator when a profile id is missing', async () => {
    await emit('a', report('a', {ownerName: 'Next Designer'}));
    const credit = fixture.nativeElement.querySelector('.reader-byline');
    expect(credit.textContent).toContain('Next Designer');
    expect(credit.querySelector('a')).toBeNull();
  });
  it('opens shared links with the public report and no protected reads', async () => {
    service.getPublicCommunitySolutionPreview.and.callFake(async (id: string) =>
      report(id, {comments:[{authorName:'Guest', content:'Public comment'}]}));
    await openAsGuest();
    expect(fixture.nativeElement.querySelector('.reader-prose').textContent).toContain('The problem.');
    expect(fixture.nativeElement.querySelector('.comment-copy').textContent).toContain('Public comment');
    expect(fixture.nativeElement.querySelector('.reader-manage')).toBeNull();
    params.next(convertToParamMap({id:'b'}));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Report b');
    expect(service.getPublicCommunitySolutionPreview.calls.allArgs()).toEqual([['a'], ['b']]);
    expect(service.getSolution).not.toHaveBeenCalled();
    expect(auth.getUserFromEmail).not.toHaveBeenCalled();
    expect(auth.getAUser).not.toHaveBeenCalled();
  });
  it('shares a public solution without account or return parameters', async () => {
    service.getPublicCommunitySolutionPreview.and.resolveTo(report('a'));
    await openAsGuest();
    fixture.nativeElement.querySelector('.reader-meta button').click();
    const dialog = document.querySelector<HTMLDialogElement>('dialog.gsl-share[open]')!;
    expect(dialog.querySelector('input')!.value).toBe('https://globalsolutionlab.com/share/solution-view/a');
    expect(dialog.querySelectorAll('nav a').length).toBe(5);
    expect(dialog.textContent).toContain('Report a');
    const copy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    dialog.querySelector<HTMLButtonElement>('.gsl-link button')!.click();
    await fixture.whenStable();
    expect(copy).toHaveBeenCalledOnceWith('https://globalsolutionlab.com/share/solution-view/a');
    expect(dialog.querySelector('[role=status]')!.textContent).toBe('Link copied.');
    copy.and.rejectWith(new Error('Permission denied'));
    dialog.querySelector<HTMLButtonElement>('.gsl-link button')!.click();
    await fixture.whenStable();
    const input = dialog.querySelector('input')!;
    expect(input.selectionEnd).toBe(input.value.length);
    expect(input.selectionStart).toBe(0);
    expect(dialog.querySelector('[role=status]')!.textContent).toContain('selected link');
    dialog.close();
  });
  it('does not offer public sharing for a private team report', async () => {
    await emit('a', report('a', { isPrivate: true }));
    expect(fixture.nativeElement.querySelector('.reader-meta button')).toBeNull();
    expect(component.canShare).toBeFalse();
  });
  it('clears a private report on logout and respects the public visibility check', async () => {
    await emit('a',report('a',{title:'Members only'}));
    expect(service.getPublicCommunitySolutionPreview).not.toHaveBeenCalled();
    service.getPublicCommunitySolutionPreview.and.rejectWith({code:'functions/not-found'});
    await openAsGuest();
    expect(rows.get('a')!.observed).toBeFalse();
    expect(service.getPublicCommunitySolutionPreview).toHaveBeenCalledTimes(1);
    expect(component.state).toBe('missing');
    expect(fixture.nativeElement.textContent).not.toContain('Members only');
    expect(document.title).not.toContain('Members only');
  });
  it('recovers from a temporary guest failure without a page refresh', fakeAsync(() => {
    authUser.next(null);
    service.getPublicCommunitySolutionPreview.and.callFake(() => {
      service.getPublicCommunitySolutionPreview.and.resolveTo(report());
      return Promise.reject({code:'functions/unavailable'});
    });
    fixture.detectChanges();
    tick(100);
    expect(component.state).toBe('loading');
    tick(600);
    fixture.detectChanges();
    expect(service.getPublicCommunitySolutionPreview).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Report a');
    expect(service.getSolution).not.toHaveBeenCalled();
  }));
  it('stops after one retry and leaves manual retry available', fakeAsync(() => {
    authUser.next(null);
    service.getPublicCommunitySolutionPreview.and.rejectWith({code:'functions/internal'});
    fixture.detectChanges();
    tick(3000);
    fixture.detectChanges();
    expect(service.getPublicCommunitySolutionPreview).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('Try again');
  }));
  it('cancels a pending guest retry when navigating away', fakeAsync(() => {
    authUser.next(null);
    service.getPublicCommunitySolutionPreview.and.rejectWith({code:'functions/deadline-exceeded'});
    fixture.detectChanges();
    tick(100);
    service.getPublicCommunitySolutionPreview.and.resolveTo(report('b'));
    params.next(convertToParamMap({id:'b'}));
    tick(1000);
    expect(service.getPublicCommunitySolutionPreview.calls.allArgs()).toEqual([['a'], ['b']]);
    expect(component.currentSolution.title).toBe('Report b');
  }));
  it('ignores a late public response after signing in', async () => {
    let resolveGuest!: (value: any) => void;
    service.getPublicCommunitySolutionPreview.and.callFake(() => new Promise(resolve => resolveGuest = resolve));
    authUser.next(null);
    fixture.detectChanges();
    authUser.next({uid:'owner'});
    resolveGuest(report('a',{title:'Guest copy'}));
    await emit('a',report('a',{title:'Live report'}));
    expect(component.currentSolution.title).toBe('Live report');
    expect(component.iscreatorOfThisSolution).toBeTrue();
  });
  it('shows a stable loading state rather than an empty report', () => {
    fixture.detectChanges();
    expect(component.state).toBe('loading');expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Loading');
    expect(fixture.nativeElement.querySelector('.reader-heading')).toBeNull();
  });
  it('renders the reader with one document title and all contents targets', async () => {
    await emit('a',report());
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(1);
    for(const h of component.reading.headings) expect(fixture.nativeElement.querySelector('#'+h.id)).not.toBeNull();
    expect(component.returnUrl.toString()).toBe('/home?tab=discover');
  });
  it('keeps section links on the report even with the application base URL', async () => {
    await emit('a',report());
    const link = fixture.nativeElement.querySelector('.reader-method a');
    const event = new MouseEvent('click', {bubbles:true,cancelable:true});
    const target = fixture.nativeElement.querySelector('.reader-prose .reader-anchor');
    const scroll = spyOn(target,'scrollIntoView');
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBeTrue();expect(scroll).toHaveBeenCalled();
  });
  it('keeps alignment when rendering saved paragraphs and promoted headings without trusting other styles', async () => {
    await emit('a', report('a', { content:
      '<h1 style="text-align:center;">The proposal</h1>' +
      '<p style="text-align:center;position:fixed;">A centered paragraph.</p>' +
      '<p style="text-align:right;"><strong>Next steps</strong></p>' +
      '<p style="text-align:justify;">A longer paragraph.</p>' +
      '<p>Ordinary text.</p>' }));
    const prose: HTMLElement = fixture.nativeElement.querySelector('.reader-prose');
    expect(getComputedStyle(prose.querySelector('h2')!).textAlign).toBe('center');
    expect(getComputedStyle(prose.querySelector('h3')!).textAlign).toBe('right');
    const paragraphs = prose.querySelectorAll('p');
    expect(getComputedStyle(paragraphs[0]).textAlign).toBe('center');
    expect(paragraphs[0].hasAttribute('style')).toBeFalse();
    expect(getComputedStyle(paragraphs[1]).textAlign).toBe('justify');
    expect(getComputedStyle(paragraphs[2]).textAlign).not.toBe('center');
  });
  it('renders authored font sizes relative to the reading size without merging sized paragraphs', async () => {
    const sizes = ['tiny', 'small', 'big', 'huge'];
    const lines = Array.from({ length: 24 }, (_, i) =>
      `<p><span class="text-${sizes[i % sizes.length]}">Line ${i}</span></p>`).join('');
    await emit('a', report('a', { content:
      '<p><strong>Problem State</strong></p>' + lines +
      '<p><strong>Preferred State</strong></p><p>Default size</p>' }));
    const paragraphs = fixture.nativeElement.querySelectorAll('.reader-prose p');
    expect(paragraphs.length).toBe(25);
    const normal = parseFloat(getComputedStyle(paragraphs[24]).fontSize);
    [0.7, 0.85, 1.4, 1.8].forEach((scale, i) => {
      expect(parseFloat(getComputedStyle(paragraphs[i].firstElementChild).fontSize)).toBeCloseTo(normal * scale, 1);
    });
  });
  it('shows the selected typeface and exact point size without allowing unrelated inline styles', async () => {
    await emit('a', report('a', { content:
      '<p><span style="font-size:12pt;font-family:Georgia, serif;position:fixed;">Example</span>' +
      '<span style="font-family:&quot;Times New Roman&quot;, Times, serif;font-size:13pt;">Larger</span>' +
      '<span style="font-size:1000pt;font-family:Unknown;">Ignored</span></p>' }));
    const spans = fixture.nativeElement.querySelectorAll('.reader-prose p span');
    expect(parseFloat(getComputedStyle(spans[0]).fontSize)).toBeCloseTo(16, 1);
    expect(getComputedStyle(spans[0]).fontFamily).toContain('Georgia');
    expect(parseFloat(getComputedStyle(spans[1]).fontSize)).toBeCloseTo(13 * 4 / 3, 1);
    expect(getComputedStyle(spans[1]).fontFamily).toContain('Times New Roman');
    expect(spans[0].hasAttribute('style')).toBeFalse();
    expect(spans[2].classList.length).toBe(0);
  });
  it('restores authored fragment targets after sanitization and when report text changes', async () => {
    await emit('a',report('a',{content:'<h2 id="original-section">Problem</h2><p>Original section.</p>'}));
    expect(fixture.nativeElement.querySelector('#original-section')).not.toBeNull();
    await emit('a',report('a',{content:'<h2 id="changed-section">Preferred State</h2><p>A revision.</p>'}));
    expect(fixture.nativeElement.querySelector('#original-section')).toBeNull();
    expect(fixture.nativeElement.querySelector('#changed-section')).not.toBeNull();
  });
  it('does not replace report DOM when live likes or comments change', async () => {
    await emit('a',report());const node=fixture.nativeElement.querySelector('.reader-prose h2');
    await emit('a',report('a',{numLike:'12',comments:[{authorName:'Guest',content:'Thoughtful response.'}]}));
    expect(fixture.nativeElement.querySelector('.reader-prose h2')).toBe(node);
    expect(fixture.nativeElement.querySelector('.comment-copy').textContent).toContain('Thoughtful response.');
  });
  it('unsubscribes the previous route and rejects late content', async () => {
    authUser.next({uid:'owner',email:'owner@example.com'});
    await emit('a',report('a',{ownerAccountId:'owner'}));
    expect(component.iscreatorOfThisSolution).toBeTrue();
    params.next(convertToParamMap({id:'b'}));fixture.detectChanges();
    expect(component.iscreatorOfThisSolution).toBeFalse();expect(rows.get('a')!.observed).toBeFalse();
    await emit('b',report('b',{authorAccountId:'other'}));rows.get('a')!.next(report('a'));
    expect(component.currentSolution.title).toBe('Report b');expect(component.iscreatorOfThisSolution).toBeFalse();
  });
  it('handles unavailable reports and network errors', async () => {
    await emit('a',undefined);expect(component.state).toBe('missing');
    rows.set('a',new Subject());component.loadSolutionData('a');rows.get('a')!.error(new Error('offline'));fixture.detectChanges();
    expect(component.state).toBe('error');expect(fixture.nativeElement.textContent).toContain('Try again');
  });
  it('sanitizes rich HTML and handles missing covers, dates and evaluation fields', async () => {
    await emit('a',report('a',{content:'<h2>Problem</h2><img src="x" onerror="alert(1)"><script>alert(2)</script>',evaluationSummary:{average:'NaN'},submissionDate:'broken',image:''}));
    const prose=fixture.nativeElement.querySelector('.reader-prose');
    expect(prose.querySelector('script')).toBeNull();expect(prose.innerHTML).not.toContain('onerror');
    expect(fixture.nativeElement.querySelector('.reader-cover')).toBeNull();expect(component.evaluationScore).toBeNull();expect(component.timeElapsed).toBe('');
  });
  it('falls back safely when profile lookups fail', async () => {
    auth.getAUser.and.returnValue(of(undefined));
    await emit('a',report('a',{comments:[{authorId:'missing',authorName:'Original author',content:'Hello'}]}));
    expect(component.getCommentAuthorName(component.commentAuthors[0],component.comments[0])).toBe('Original author');
  });
  it('requires login for likes and comments without writing', async () => {
    await openAsGuest();const navigate=spyOn(TestBed.inject(Router),'navigate').and.resolveTo(true);
    await component.addLike();component.addComment();
    expect(navigate).toHaveBeenCalled();expect(service.addLikes).not.toHaveBeenCalled();expect(service.addCommentToSolution).not.toHaveBeenCalled();
  });
  it('retains a comment draft and displays a failed save', async () => {
    await emit('a',report());component.comment='A useful question.';component.openDialog('comment');fixture.detectChanges();
    service.addCommentToSolution.and.rejectWith(new Error('denied'));await component.confirmAction();fixture.detectChanges();
    expect(component.comment).toBe('A useful question.');expect(component.busy).toBeFalse();expect(component.dialogMode).toBe('comment');expect(component.actionError).toContain('could not be saved');
    component.closeDialog();expect(document.body.style.overflow).not.toBe('hidden');
  });
  it('does not show management to regular owners and rejects an old open dialog',async()=>{
    authUser.next({uid:'owner', email:'owner@example.com'});
    await emit('a',report());
    component.publication = {i:1908,s:'report',t:'Report',names:['Author']} as any;
    fixture.detectChanges();
    expect(component.iscreatorOfThisSolution).toBeTrue();
    expect(fixture.nativeElement.querySelector('.reader-manage')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Manage publication');
    expect(fixture.nativeElement.textContent).toContain('Suggest a correction');
    component.dialogMode='delete';
    await component.confirmAction();
    expect(service.deleteSolution).not.toHaveBeenCalled();
  });

  it('does not allow non-owners to delete a solution', async () => {
    await emit('a',report());component.dialogMode='delete';await component.confirmAction();expect(service.deleteSolution).not.toHaveBeenCalled();
  });
  it('shows one logo and reuses the account navbar only for signed-in readers', async () => {
    await openAsGuest();
    expect(fixture.nativeElement.querySelector('.reader-logo img').getAttribute('width')).toBe('40');
    expect(fixture.debugElement.query(By.directive(NavbarComponent))).toBeNull();
    authUser.next({uid:'reader',email:'reader@example.com',firstName:'Reader'});
    await emit('a',report());
    const nav=fixture.debugElement.query(By.directive(NavbarComponent)).componentInstance as NavbarComponent;
    expect(nav.readerMode).toBeTrue();expect(nav.sideBarBig).toBeFalse();expect(nav.readerReturnUrl.toString()).toBe('/home?tab=discover');
    expect(fixture.nativeElement.querySelectorAll('img[alt="Global Solutions Lab"]').length).toBe(1);
    const button=fixture.nativeElement.querySelector('button[aria-controls="navbar-account-dropdown"]');button.click();fixture.detectChanges();
    const focus=spyOn(button,'focus').and.callThrough();
    expect(button.getAttribute('aria-expanded')).toBe('true');expect(fixture.nativeElement.querySelector('#navbar-account-dropdown')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#navbar-account-dropdown')).toBeNull();
    expect(focus).toHaveBeenCalledWith({preventScroll:true});
    const mobile=fixture.nativeElement.querySelector('button[aria-controls="navbar-mobile-account-dropdown"]');
    expect(mobile.querySelector('.navbar-reader-avatar')).not.toBeNull();
    mobile.click();fixture.detectChanges();expect(fixture.nativeElement.querySelector('#navbar-mobile-account-dropdown')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));fixture.detectChanges();
    expect(document.activeElement).toBe(mobile);
    mobile.click();fixture.detectChanges();
    document.body.click();fixture.detectChanges();expect(fixture.nativeElement.querySelector('#navbar-mobile-account-dropdown')).toBeNull();
    authUser.next(null);fixture.detectChanges();expect(fixture.debugElement.query(By.directive(NavbarComponent))).toBeNull();
  });
  it('keeps all participants at the top, including unavailable profiles, without exposing emails', async () => {
    auth.getUserFromEmail.and.callFake((email:string)=>of(email==='one@example.com'?[{uid:'one',email,firstName:'Alex',lastName:'Rivera'}]:[]));
    await emit('a',report('a',{participants:[{name:'ONE@example.com'},{name:'two@example.com'},{name:'one@example.com'}]}));
    const details=fixture.nativeElement.querySelector('.reader-heading details.reader-participants') as HTMLDetailsElement;
    expect(details).not.toBeNull();expect(details.open).toBeFalse();expect(details.querySelectorAll('li').length).toBe(2);
    expect(details.textContent).toContain('Alex Rivera');expect(details.textContent).toContain('Participant 2');expect(details.textContent).not.toContain('@');
    expect(fixture.nativeElement.querySelector('.reader-column .reader-team')).toBeNull();
    details.open=true;details.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(details.open).toBeFalse();
    details.open=true;document.body.click();expect(details.open).toBeFalse();
  });
  it('renders one participant without an expander and clears the list on route changes', async () => {
    auth.getUserFromEmail.and.returnValue(of([{uid:'one',firstName:'Alex'}]));
    await emit('a',report('a',{participants:{one:'one@example.com'}}));
    expect(fixture.nativeElement.querySelector('.reader-single-participant').textContent).toContain('Alex');
    expect(fixture.nativeElement.querySelector('.reader-participants')).toBeNull();
    params.next(convertToParamMap({id:'b'}));fixture.detectChanges();expect(component.participants).toEqual([]);
    await emit('b',report('b'));expect(fixture.nativeElement.querySelector('.reader-single-participant')).toBeNull();
  });
});
