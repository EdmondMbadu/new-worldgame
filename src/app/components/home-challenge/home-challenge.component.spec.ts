import { HomeChallengeComponent } from './home-challenge.component';
import { of, Subject, throwError } from 'rxjs';

describe('HomeChallengeComponent', () => {
  const pageId2025 = '1eKg1Mn15M8yRmRIScw5';
  const pageId2026 = 'sJBETWwiB3IZ9kDvjDCv';
  const pageSlug2026 = 'entp-601-2026';

  function createComponent(resolveChallengePage: jasmine.Spy) {
    const route = {
      snapshot: {
        paramMap: {
          get: () => pageSlug2026,
        },
      },
    };
    const router = {
      url: `/home-challenge/${pageSlug2026}`,
      navigate: jasmine.createSpy('navigate'),
    };
    const challenge = {
      resolveChallengePage,
    };
    const questionTemplates = {
      watchForChallenge: () => of({
        challengePageId: pageId2026,
        mode: 'standard',
        revision: 0,
        locales: { en: {}, fr: {} },
      }),
      createEditorDraft: () => ({ en: {}, fr: {} }),
    };
    const auth = {
      currentUser: {},
      searchUsers: jasmine.createSpy(),
      getALlUsers: jasmine.createSpy(),
      getUserFromEmail: jasmine
        .createSpy('getUserFromEmail')
        .and.callFake((email: string) =>
          of([
            {
              email,
              displayName:
                email === 'amy@example.com' ? 'Amy Smith' : email,
            },
          ])
        ),
    };

    const component = new (HomeChallengeComponent as any)(
      route,
      auth,
      router,
      {},
      {},
      {},
      {},
      challenge,
      {},
      {},
      {},
      {},
      questionTemplates
    ) as HomeChallengeComponent;

    return { component, router, auth };
  }

  it('only looks up typed names, excludes existing roles and unsubscribes on close', () => {
    const { component, auth } = createComponent(jasmine.createSpy());
    const people = new Subject<any[]>();
    auth.searchUsers.and.returnValue(people);
    component.participants = ['member@example.test'];
    component.adminEmails = ['may@example.test'];
    const hits = [{email: 'Member@example.test'}, {email: 'may@example.test'}];
    component.toggle('showAddTeamMember');
    expect(auth.getALlUsers).not.toHaveBeenCalled();
    expect(auth.searchUsers).not.toHaveBeenCalled();
    component.userSearchQuery = 'm';
    component.onUserSearchChange();
    people.next(hits);
    expect(component.userSearchResults.map(u => u.email)).toEqual(['may@example.test']);
    component.selectUserToAdd(component.userSearchResults[0]);
    expect(people.observed).toBeFalse();
    component.toggle('showAddTeamMember');
    component.toggle('showAddAdmin');
    component.adminSearchQuery = 'm';
    component.onAdminSearchChange();
    people.next(hits);
    expect(component.adminSearchResults.map(u => u.email)).toEqual(['Member@example.test']);
    component.toggle('showAddAdmin');
    expect(people.observed).toBeFalse();
    expect(auth.getALlUsers).not.toHaveBeenCalled();
  });

  it('shows link cards on the first live emission even if another solution fails', () => {
    const {component} = createComponent(jasmine.createSpy());
    const stream = new Subject<any[]>();
    const service = (component as any).challenge;
    service.getUserChallengesForPage = () => stream;
    service.getUserChallengesForPageOnce = jasmine.createSpy();
    (component as any).solution.getSolution = (id:string) => id === 'one'
      ? throwError(() => new Error('restricted')) : of({title:'Live title'});
    component.challengePageId = pageId2026;
    component.loadPageChallenges();
    expect(component.linksLoading).toBeTrue();
    stream.next([{id:'one',title:'First',challengePageId:pageId2026},{id:'two',title:'Second',challengePageId:pageId2026}]);
    expect(component.titles).toEqual(['First','Live title']);
    expect(component.linksLoading).toBeFalse();
    expect(service.getUserChallengesForPageOnce).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('distinguishes a failed connection from an unavailable space', async () => {
    const resolve = jasmine.createSpy().and.rejectWith(new Error('offline'));
    const {component} = createComponent(resolve);
    spyOn(console, 'error');
    await component.loadChallengePage(pageId2026);
    expect(component.pageReady && component.pageFailed).toBeTrue();
    resolve.and.resolveTo(null);
    await component.loadChallengePage(pageId2026);
    expect(component.pageFailed).toBeFalse();
    expect(component.allowAccess).toBeFalse();
  });

  it('rejects a stale history ID and resolves the visible slug', async () => {
    const resolveChallengePage = jasmine
      .createSpy('resolveChallengePage')
      .and.callFake(async (value: string) => {
        if (value === pageId2025) {
          return {
            id: pageId2025,
            data: {
              heading: 'Summer 2025',
            },
            loadedByCustomUrl: false,
          };
        }

        return {
          id: pageId2026,
          data: {
            customUrl: pageSlug2026,
            heading: 'Summer 2026',
          },
          loadedByCustomUrl: true,
        };
      });
    const { component } = createComponent(resolveChallengePage);
    const processChallengePageData = spyOn<any>(
      component,
      'processChallengePageData'
    );
    spyOn<any>(component, 'rememberResolvedChallengePage');

    await component.loadChallengePage(pageSlug2026, pageId2025);

    expect(resolveChallengePage.calls.allArgs()).toEqual([
      [pageId2025],
      [pageSlug2026],
    ]);
    expect(component.challengePageId).toBe(pageId2026);
    expect(processChallengePageData).toHaveBeenCalledWith(
      jasmine.objectContaining({
        customUrl: pageSlug2026,
        heading: 'Summer 2026',
      }),
      true,
      jasmine.any(Number)
    );
  });

  it('uses a valid history ID without repeating the slug query', async () => {
    const resolveChallengePage = jasmine
      .createSpy('resolveChallengePage')
      .and.resolveTo({
        id: pageId2026,
        data: {
          customUrl: pageSlug2026,
          heading: 'Summer 2026',
        },
        loadedByCustomUrl: false,
      });
    const { component } = createComponent(resolveChallengePage);
    const processChallengePageData = spyOn<any>(
      component,
      'processChallengePageData'
    );
    spyOn<any>(component, 'rememberResolvedChallengePage');

    await component.loadChallengePage(pageSlug2026, pageId2026);

    expect(resolveChallengePage).toHaveBeenCalledOnceWith(pageId2026);
    expect(component.challengePageId).toBe(pageId2026);
    expect(processChallengePageData).toHaveBeenCalledWith(
      jasmine.objectContaining({
        customUrl: pageSlug2026,
        heading: 'Summer 2026',
      }),
      true,
      jasmine.any(Number)
    );
  });

  it('keeps only links explicitly assigned to the active challenge space', () => {
    const { component } = createComponent(jasmine.createSpy('resolveChallengePage'));
    component.challengePageId = pageId2026;
    const fetchChallenges = spyOn(component, 'fetchChallenges');

    (component as any).applyPageChallenges([
      { id: 'expected-1', challengePageId: pageId2026 },
      { id: 'wrong-page', challengePageId: pageId2025 },
      { id: 'unassigned' },
    ]);

    expect(component.pageChallengeCards).toEqual([
      jasmine.objectContaining({ id: 'expected-1', challengePageId: pageId2026 }),
    ]);
    expect(fetchChallenges).toHaveBeenCalledWith(
      [jasmine.objectContaining({ id: 'expected-1' })],
      jasmine.any(Number),
      pageId2026
    );
  });

  it('authoritatively clears a previously populated grid for an empty space', () => {
    const { component } = createComponent(jasmine.createSpy('resolveChallengePage'));
    component.challengePageId = pageId2026;
    component.pageChallengeCards = [
      { id: 'stale-solution', challengePageId: pageId2025 },
    ];
    component.titles = ['Stale solution'];
    component.ids = ['stale-solution'];

    (component as any).applyPageChallenges([]);

    expect(component.pageChallengeCards).toEqual([]);
    expect(component.titles).toEqual([]);
    expect(component.ids).toEqual([]);
  });

  it('ignores a hydration result from an older page load', () => {
    const { component } = createComponent(jasmine.createSpy('resolveChallengePage'));
    component.challengePageId = pageId2026;
    const currentLoadToken = (component as any).pageLoadToken;
    const fetchChallenges = spyOn(component, 'fetchChallenges');

    (component as any).applyPageChallenges(
      [{ id: 'old-result', challengePageId: pageId2025 }],
      currentLoadToken - 1,
      pageId2025
    );

    expect(component.pageChallengeCards).toEqual([]);
    expect(fetchChallenges).not.toHaveBeenCalled();
  });

  it('builds one admin video prompt from every team and its saved work', async () => {
    const { component, auth } = createComponent(
      jasmine.createSpy('resolveChallengePage')
    );
    (auth.currentUser as any) = {
      uid: 'admin-1',
      email: 'admin@example.com',
    };
    component.challengePage.authorId = 'admin-1';
    component.heading = 'ENTP 601 2026';
    component.videoSummarySolutions = [
      {
        title: 'Clean Water Access',
        description: '<p>Make safe water available locally.</p>',
        participants: [{ name: 'amy@example.com' }],
        strategyReview: '<p>Start with a community pilot.</p>',
        status: {
          'S1-A': 'Unsafe water affects the community.',
        },
      },
      {
        title: 'Local Food Network',
        ownerEmail: 'owner@example.com',
        ownerName: 'Jordan Lee',
        content: '<h2>Connect growers with neighborhood buyers.</h2>',
      },
    ];

    await component.generateChallengeVideoScriptPrompt();

    expect(component.challengeVideoScriptPrompt).toContain(
      'Teams/solutions: 2'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      '## Team 1: Clean Water Access'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      'Team members: Amy Smith'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      'Strategy Review:\nStart with a community pilot.'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      'Unsafe water affects the community.'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      '## Team 2: Local Food Network'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      'Team members: Jordan Lee'
    );
    expect(component.challengeVideoScriptPrompt).toContain(
      'Connect growers with neighborhood buyers.'
    );
  });

  it('does not generate the challenge video prompt for a non-admin user', async () => {
    const { component, auth } = createComponent(
      jasmine.createSpy('resolveChallengePage')
    );
    (auth.currentUser as any) = {
      uid: 'participant-1',
      email: 'participant@example.com',
    };
    component.challengePage.authorId = 'admin-1';
    component.videoSummarySolutions = [{ title: 'Hidden Team Work' }];

    await component.generateChallengeVideoScriptPrompt();

    expect(component.challengeVideoScriptPrompt).toBe('');
  });
});
