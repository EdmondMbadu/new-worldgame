import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
  let rows: Map<string, Subject<any[]>>;
  let service: any;
  let auth: any;
  const report = (id = 'a', overrides = {}) => ({solutionId:id,title:`Report ${id}`,content:'<h2>Problem State</h2><p>The problem.</p><h2>Preferred State</h2><p>The future.</p>',authorName:'Author',authorAccountId:'owner',comments:[],...overrides});
  const emit = async (id: string, value: any[]) => { rows.get(id)!.next(value); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({id:'a'})); query = new BehaviorSubject(convertToParamMap({returnTo:'/home?tab=discover'}));
    authUser = new BehaviorSubject(null); rows = new Map();
    service = {
      getSolutionForNonAuthenticatedUser: jasmine.createSpy().and.callFake((id:string) => { if(!rows.has(id)) rows.set(id,new Subject());return rows.get(id); }),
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
    fixture = TestBed.createComponent(SolutionViewComponent);component=fixture.componentInstance;fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); });
  it('shows a stable loading state rather than an empty report', () => {
    expect(component.state).toBe('loading');expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Loading');
    expect(fixture.nativeElement.querySelector('.reader-heading')).toBeNull();
  });
  it('renders the reader with one document title and all contents targets', async () => {
    await emit('a',[report()]);
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(1);
    for(const h of component.reading.headings) expect(fixture.nativeElement.querySelector('#'+h.id)).not.toBeNull();
    expect(component.returnUrl.toString()).toBe('/home?tab=discover');
  });
  it('keeps section links on the report even with the application base URL', async () => {
    await emit('a',[report()]);
    const link = fixture.nativeElement.querySelector('.reader-method a');
    const event = new MouseEvent('click', {bubbles:true,cancelable:true});
    const target = fixture.nativeElement.querySelector('.reader-prose .reader-anchor');
    const scroll = spyOn(target,'scrollIntoView');
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBeTrue();expect(scroll).toHaveBeenCalled();
  });
  it('restores authored fragment targets after sanitization and when report text changes', async () => {
    await emit('a',[report('a',{content:'<h2 id="original-section">Problem</h2><p>Original section.</p>'})]);
    expect(fixture.nativeElement.querySelector('#original-section')).not.toBeNull();
    await emit('a',[report('a',{content:'<h2 id="changed-section">Preferred State</h2><p>A revision.</p>'})]);
    expect(fixture.nativeElement.querySelector('#original-section')).toBeNull();
    expect(fixture.nativeElement.querySelector('#changed-section')).not.toBeNull();
  });
  it('does not replace report DOM when live likes or comments change', async () => {
    await emit('a',[report()]);const node=fixture.nativeElement.querySelector('.reader-prose h2');
    await emit('a',[report('a',{numLike:'12',comments:[{authorName:'Guest',content:'Thoughtful response.'}]})]);
    expect(fixture.nativeElement.querySelector('.reader-prose h2')).toBe(node);
    expect(fixture.nativeElement.querySelector('.comment-copy').textContent).toContain('Thoughtful response.');
  });
  it('unsubscribes the previous route and rejects late content', async () => {
    await emit('a',[report('a',{ownerAccountId:'owner'})]);authUser.next({uid:'owner',email:'owner@example.com'});
    expect(component.iscreatorOfThisSolution).toBeTrue();
    params.next(convertToParamMap({id:'b'}));fixture.detectChanges();
    expect(component.iscreatorOfThisSolution).toBeFalse();expect(rows.get('a')!.observed).toBeFalse();
    await emit('b',[report('b',{authorAccountId:'other'})]);rows.get('a')!.next([report('a')]);
    expect(component.currentSolution.title).toBe('Report b');expect(component.iscreatorOfThisSolution).toBeFalse();
  });
  it('handles unavailable reports and network errors', async () => {
    await emit('a',[]);expect(component.state).toBe('missing');
    rows.set('a',new Subject());component.loadSolutionData('a');rows.get('a')!.error(new Error('offline'));fixture.detectChanges();
    expect(component.state).toBe('error');expect(fixture.nativeElement.textContent).toContain('Try again');
  });
  it('sanitizes rich HTML and handles missing covers, dates and evaluation fields', async () => {
    await emit('a',[report('a',{content:'<h2>Problem</h2><img src="x" onerror="alert(1)"><script>alert(2)</script>',evaluationSummary:{average:'NaN'},submissionDate:'broken',image:''})]);
    const prose=fixture.nativeElement.querySelector('.reader-prose');
    expect(prose.querySelector('script')).toBeNull();expect(prose.innerHTML).not.toContain('onerror');
    expect(fixture.nativeElement.querySelector('.reader-cover')).toBeNull();expect(component.evaluationScore).toBeNull();expect(component.timeElapsed).toBe('');
  });
  it('falls back safely when profile lookups fail', async () => {
    auth.getAUser.and.returnValue(of(undefined));
    await emit('a',[report('a',{comments:[{authorId:'missing',authorName:'Original author',content:'Hello'}]})]);
    expect(component.getCommentAuthorName(component.commentAuthors[0],component.comments[0])).toBe('Original author');
  });
  it('requires login for likes and comments without writing', async () => {
    await emit('a',[report()]);const navigate=spyOn(TestBed.inject(Router),'navigate').and.resolveTo(true);
    await component.addLike();component.addComment();
    expect(navigate).toHaveBeenCalled();expect(service.addLikes).not.toHaveBeenCalled();expect(service.addCommentToSolution).not.toHaveBeenCalled();
  });
  it('retains a comment draft and displays a failed save', async () => {
    await emit('a',[report()]);authUser.next({uid:'user',firstName:'Reader'});component.comment='A useful question.';component.openDialog('comment');fixture.detectChanges();
    service.addCommentToSolution.and.rejectWith(new Error('denied'));await component.confirmAction();fixture.detectChanges();
    expect(component.comment).toBe('A useful question.');expect(component.busy).toBeFalse();expect(component.dialogMode).toBe('comment');expect(component.actionError).toContain('could not be saved');
    component.closeDialog();expect(document.body.style.overflow).not.toBe('hidden');
  });
  it('does not allow non-owners to delete a solution', async () => {
    await emit('a',[report()]);component.dialogMode='delete';await component.confirmAction();expect(service.deleteSolution).not.toHaveBeenCalled();
  });
  it('shows one logo and reuses the account navbar only for signed-in readers', async () => {
    await emit('a',[report()]);
    expect(fixture.nativeElement.querySelector('.reader-logo img').getAttribute('width')).toBe('40');
    expect(fixture.debugElement.query(By.directive(NavbarComponent))).toBeNull();
    authUser.next({uid:'reader',email:'reader@example.com',firstName:'Reader'});fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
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
    await emit('a',[report('a',{participants:[{name:'ONE@example.com'},{name:'two@example.com'},{name:'one@example.com'}]})]);
    const details=fixture.nativeElement.querySelector('.reader-heading details.reader-participants') as HTMLDetailsElement;
    expect(details).not.toBeNull();expect(details.open).toBeFalse();expect(details.querySelectorAll('li').length).toBe(2);
    expect(details.textContent).toContain('Alex Rivera');expect(details.textContent).toContain('Participant 2');expect(details.textContent).not.toContain('@');
    expect(fixture.nativeElement.querySelector('.reader-column .reader-team')).toBeNull();
    details.open=true;details.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(details.open).toBeFalse();
    details.open=true;document.body.click();expect(details.open).toBeFalse();
  });
  it('renders one participant without an expander and clears the list on route changes', async () => {
    auth.getUserFromEmail.and.returnValue(of([{uid:'one',firstName:'Alex'}]));
    await emit('a',[report('a',{participants:{one:'one@example.com'}})]);
    expect(fixture.nativeElement.querySelector('.reader-single-participant').textContent).toContain('Alex');
    expect(fixture.nativeElement.querySelector('.reader-participants')).toBeNull();
    params.next(convertToParamMap({id:'b'}));fixture.detectChanges();expect(component.participants).toEqual([]);
    await emit('b',[report('b')]);expect(fixture.nativeElement.querySelector('.reader-single-participant')).toBeNull();
  });
});
