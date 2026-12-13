import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NEVER, of, Subject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { PresenceService } from '../../services/presence.service';
import { SolutionService } from '../../services/solution.service';
import { DashboardComponent } from './dashboard.component';

describe('Solution dashboard', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let root: HTMLElement;
  let read: jasmine.Spy;
  let online: Subject<Set<string>>;
  const solution = { title: 'Urban gardens', isPrivate: true, authorAccountId: 'owner' };

  beforeEach(async () => {
    online = new Subject<Set<string>>();
    read = jasmine.createSpy('getSolution').and.returnValue(of(solution));
    await TestBed.configureTestingModule({
      declarations: [DashboardComponent],
      imports: [RouterModule, FormsModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          snapshot: { paramMap: convertToParamMap({id:'example'}) }, queryParams: of({})
        }},
        { provide: AuthService, useValue: {currentUser:{uid:'owner'}, getALlUsers: jasmine.createSpy('unfiltered'), searchUsers: jasmine.createSpy(), getAUser:jasmine.createSpy()} },
        { provide: AngularFireFunctions, useValue: {} },
        { provide: DataService, useValue: {} },
        { provide: SolutionService, useValue: {getSolution: read} },
        { provide: PresenceService, useValue: {watchOnlineUids$: () => online} }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
    root = fixture.nativeElement;
  });

  it('keeps the discussion count current without changing the evaluation badge', fakeAsync(() => {
    const translations = TestBed.inject(TranslateService);
    translations.setTranslation('en', {
      dashboard: {workspace: {teamPresence: '{{online}} of {{total}} online'}}
    });
    translations.use('en');
    read.and.returnValue(of({...solution, evaluationDetails: [{}, {}]}));
    fixture.detectChanges();
    tick();
    const count = root.querySelector('a[href="/full-discussion/example"] .team-presence')!;
    online.next(new Set(['owner']));
    fixture.detectChanges();
    expect(count.textContent?.trim()).toBe('1 of 1 online');
    online.next(new Set());
    fixture.detectChanges();
    expect(count.textContent?.trim()).toBe('0 of 1 online');
    expect(root.querySelector('.tools .count')?.textContent?.trim()).toBe('2');
  }));

  it('links the six illustrated tools and both work areas to the current solution', () => {
    fixture.detectChanges();
    expect(root.querySelector('h1')?.textContent).toContain(solution.title);
    const links = Array.from(root.querySelectorAll('main a:not(.back)'), a => a.getAttribute('href'));
    expect(links).toEqual(['solution-launch', 'playground-steps', 'meeting', 'full-discussion',
      'solution-details', 'document-files', 'whiteboard', 'evaluation-summary'].map(path => '/' + path + '/example'));
    expect(root.querySelectorAll('.tools a svg use').length).toBe(6);
  });

  it('prefills a member from Launch without adding or inviting them', () => {
    TestBed.inject(ActivatedRoute).queryParams = of({openInvite:'true'});
    spyOn(TestBed.inject(Router), 'getCurrentNavigation').and.returnValue({extras:{state:{launchMemberId:'member'}}} as any);
    const lookup = TestBed.inject(AuthService).getAUser as jasmine.Spy;
    lookup.and.returnValue(of({uid:'member',email:'peer@example.org'}));
    fixture.detectChanges();
    expect(lookup).toHaveBeenCalledOnceWith('member');
    expect(fixture.componentInstance.newTeamMember).toBe('peer@example.org');
    expect(fixture.componentInstance.pendingParticipants).toEqual([]);
    expect(fixture.componentInstance.invitedParticipants).toEqual([]);
  });

  it('opens the email dialog without publishing an invitation', () => {
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.invite')!.click();
    const dialog = root.querySelector('dialog')!;
    expect(dialog.open).toBeTrue();
    expect(TestBed.inject(AuthService).getALlUsers).not.toHaveBeenCalled();
    expect(fixture.componentInstance.showInviteModal).toBeFalse();
    dialog.close();
  });

  it('cancels old directory searches and keeps an exact match on blur', () => {
    const first = new Subject<any[]>();
    const second = new Subject<any[]>();
    (TestBed.inject(AuthService).searchUsers as jasmine.Spy).and.returnValues(first, second);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.openTeamDialog();
    const input = root.querySelector<HTMLInputElement>('#teamMemberInput')!;
    input.value = 'al';
    input.dispatchEvent(new Event('input'));
    input.value = 'Alex@example.test';
    input.dispatchEvent(new Event('input'));
    expect(first.observed).toBeFalse();
    second.next([{email: 'alex@example.test'}]);
    input.dispatchEvent(new Event('blur'));
    expect(second.observed).toBeFalse();
    expect(page.selectedUser?.email).toBe('alex@example.test');
    expect(page.showUserSuggestions).toBeFalse();
  });

  it('asks for confirmation before changing visibility', () => {
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.setting button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.community-visibility-modal')).toBeTruthy();
    expect(fixture.componentInstance.isCommunityVisible).toBeFalse();
  });

  it('shows a retry action instead of workspace controls when loading stalls', fakeAsync(() => {
    read.and.returnValues(NEVER, of(solution));
    fixture.detectChanges();
    tick(15001);
    fixture.detectChanges();
    expect(root.querySelector('.settings')).toBeNull();
    root.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('h1')?.textContent).toContain(solution.title);
  }));
});
