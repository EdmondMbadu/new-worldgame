import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { JoinSolutionComponent } from './join-solution.component';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { SolutionService } from '../../services/solution.service';
import { JoinRequest } from '../../models/solution';

describe('Invitation loading', () => {
  const user = { uid: 'user', email: 'reader@example.org' };
  let page: JoinSolutionComponent;
  let service: jasmine.SpyObj<SolutionService>;
  let request: Subject<JoinRequest | undefined>;

  beforeEach(() => {
    request = new Subject();
    service = jasmine.createSpyObj('SolutionService', [
      'getSolution',
      'getJoinRequestForUser',
      'listPendingJoinRequests',
      'requestToJoin',
    ]);
    service.getSolution.and.returnValue(of({ title: 'Clean water' }));
    service.getJoinRequestForUser.and.returnValue(request);
    page = new JoinSolutionComponent(
      { snapshot: { paramMap: convertToParamMap({ id: 'team' }) } } as ActivatedRoute,
      {} as Router,
      service,
      { currentUser: user, user$: new BehaviorSubject(user) } as unknown as AuthService,
      {} as DataService,
    );
  });
  afterEach(() => page.ngOnDestroy());

  it('renders a readable project while checking a request, and preserves a pending status', () => {
    page.ngOnInit();
    expect(page.loading).toBeFalse();
    expect(page.solution.title).toBe('Clean water');
    expect(page.requestUnavailable).toBeTrue();
    request.next({ status: 'pending' } as JoinRequest);
    expect(page.myRequestStatus).toBe('pending');
    expect(page.requestUnavailable).toBeFalse();
  });

  it('distinguishes an inaccessible request from no request and allows a retry', async () => {
    page.ngOnInit();
    request.error(new Error('denied'));
    expect(page.myRequestStatus).toBe('unavailable');
    expect(page.loadFailed).toBeFalse();
    await page.sendJoinRequest();
    expect(service.requestToJoin).not.toHaveBeenCalled();
    service.getJoinRequestForUser.and.returnValue(of(undefined));
    page.load();
    expect(page.myRequestStatus).toBe('none');
    page.openRequestModal();
    expect(page.showRequestModal).toBeTrue();
    expect(service.listPendingJoinRequests).not.toHaveBeenCalled();
  });

  it('ends loading when the invitation is unavailable', () => {
    service.getSolution.and.returnValue(throwError(() => new Error('offline')));
    page.ngOnInit();
    expect(page.loading).toBeFalse();
    expect(page.loadFailed).toBeTrue();
  });

  it('does not invent a recruitment profile or allow a second request from a member', async () => {
    service.getSolution.and.returnValue(of({ participants: { person: user.email } }));
    page.ngOnInit();
    expect(page.alreadyMember).toBeTrue();
    expect(page.recruitmentProfile).toEqual({});
    expect(service.getJoinRequestForUser).not.toHaveBeenCalled();
    await page.sendJoinRequest();
    expect(service.requestToJoin).not.toHaveBeenCalled();
  });

  it('keeps paused invitations readable but blocks new requests', () => {
    service.getSolution.and.returnValue(of({ broadcastStatus: 'paused' }));
    page.ngOnInit();
    request.next(undefined);
    page.openRequestModal();
    expect(page.showRequestModal).toBeFalse();
    expect(page.loadFailed).toBeFalse();
  });

  it('shows a failed owner lookup separately from an empty inbox', () => {
    service.getSolution.and.returnValue(of({ authorAccountId: user.uid, authorEmail: user.email }));
    service.listPendingJoinRequests.and.returnValue(throwError(() => new Error('denied')));
    page.ngOnInit();
    page.pendingRequests$.subscribe();
    expect(page.isOwner).toBeTrue();
    expect(page.requestsFailed).toBeTrue();
    expect(page.loadFailed).toBeFalse();
  });
});

describe('Invitation form', () => {
  it('opens the optional note and submits once, then shows a pending request', async () => {
    const send = jasmine.createSpy().and.resolveTo();
    const user = { uid: 'person', email: 'person@example.org' };
    TestBed.configureTestingModule({
      declarations: [JoinSolutionComponent],
      imports: [CommonModule, FormsModule, RouterModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'team' }) } } },
        { provide: AuthService, useValue: { currentUser: user, user$: of(user) } },
        { provide: DataService, useValue: {} },
        {
          provide: SolutionService,
          useValue: {
            getSolution: () => of({ title: 'Test project', recruitmentProfile: { completionDate: 'TBD' } }),
            getJoinRequestForUser: () => of(undefined),
            requestToJoin: send,
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(JoinSolutionComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement;
    root.querySelector('header button.primary').click();
    const dialog = root.querySelector('dialog');
    expect(dialog.open).toBeTrue();
    const message = dialog.querySelector('textarea');
    message.value = 'I can help with research.';
    message.dispatchEvent(new Event('input'));
    expect(send).not.toHaveBeenCalled();
    dialog.querySelector('button[type=submit]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(send).toHaveBeenCalledOnceWith(
      'team',
      jasmine.objectContaining(user),
      'I can help with research.',
    );
    expect(dialog.open).toBeFalse();
    expect(fixture.componentInstance.myRequestStatus).toBe('pending');
    expect(root.querySelector('header button.primary')).toBeNull();
  });
});
