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
});
