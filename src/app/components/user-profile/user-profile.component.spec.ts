import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { UserProfileComponent } from './user-profile.component';

describe('Member profile actions', () => {
  const viewer = {uid: 'viewer'};
  let viewer$: BehaviorSubject<any>;
  let params: BehaviorSubject<any>;
  let follow: jasmine.Spy;
  let profile: UserProfileComponent;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    viewer$ = new BehaviorSubject(viewer);
    params = new BehaviorSubject(convertToParamMap({id: 'a'}));
    follow = jasmine.createSpy().and.resolveTo();
    const queryParamMap = convertToParamMap({});
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          paramMap: params, queryParamMap: of(queryParamMap), snapshot: { queryParamMap },
        } },
        { provide: AuthService, useValue: { user$: viewer$, getAUser: (uid: string) =>
          of(uid === 'missing' ? undefined : {uid, followersArray: uid === 'a' ? ['viewer'] : []}) } },
        { provide: DataService, useValue: { setProfileFollow: follow } },
      ],
    }).overrideComponent(UserProfileComponent, { set: {template: '', imports: []} });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(UserProfileComponent);
    profile = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('updates the right memberships and closes the previous conversation when navigating', async () => {
    expect(profile.following).toBeTrue();
    await profile.toggleFollow();
    expect(follow).toHaveBeenCalledWith('viewer', 'a', false);
    profile.message();
    expect(profile.dmOpen).toBeTrue();
    params.next(convertToParamMap({id: 'b'}));
    expect(profile.dmOpen).toBeFalse();
    expect(profile.following).toBeFalse();
    await profile.toggleFollow();
    expect(follow).toHaveBeenCalledWith('viewer', 'b', true);
    params.next(convertToParamMap({id: 'missing'}));
    expect(profile.unavailable).toBeTrue();
    expect(profile.user).toBeUndefined();
  });

  it('routes signed-out follow and message requests to login', async () => {
    viewer$.next(null);
    await profile.toggleFollow();
    profile.message();
    expect(follow).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate.calls.allArgs().map(args => args[1].queryParams.intent)).toEqual(['follow', 'message']);
  });
});
