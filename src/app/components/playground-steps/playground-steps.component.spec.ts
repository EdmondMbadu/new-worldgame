import { TestBed, DeferBlockBehavior } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { CKEditorModule } from '@ckeditor/ckeditor5-angular';
import { BehaviorSubject, of, NEVER, Subject } from 'rxjs';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { PlaygroundStepComponent } from '../playground-step/playground-step.component';
import { PlaygroundStepsComponent } from './playground-steps.component';
import { AuthService } from '../../services/auth.service';
import { ActivityService } from '../../services/activity.service';
import { SolutionService } from '../../services/solution.service';
import { DataService } from '../../services/data.service';
import { TimeService } from '../../services/time.service';
import { WorkspacePresenceService, WorkspaceVisitor, currentVisitors } from './workspace-presence.service';
import { PresenceService } from '../../services/presence.service';
import { ChatContextService } from '../../services/chat-context.service';
import { DiscussionNotificationsService } from '../../services/discussion-notifications.service';
import { LanguageService } from '../../services/language.service';
import { PlaygroundQuestionTemplateService } from '../../services/playground-question-template.service';

describe('Collaborative writing', () => {
  function setup() {
    spyOn(PlaygroundStepComponent.prototype, 'loadEditor').and.resolveTo();
    const user = { firstName: 'Alex', lastName: 'Lee', email: 'alex@example.org', uid: 'abc' };
    const teammate = { firstName: 'Sam', email: 'sam@example.org', uid: 'other' };
    const solution = new BehaviorSubject<any>({
      solutionId: 'demo',
      title: 'Solar power for rural clinics',
      participants: [user.email, teammate.email],
      status: { 'S1-A': '<p>When the sun goes down, a clinic still needs light.</p>' },
    });
    const typing = new BehaviorSubject<any[]>([]);
    const chat = new BehaviorSubject<any[]>([]);
    const visitors = new BehaviorSubject<WorkspaceVisitor[] | null>(null);
    const notifications = new BehaviorSubject<any[]>([]);
    const calls: any[] = [];
    const db = {
      getSolution: () => solution,
      savePlaygroundChanges: async (_: string, edits: any, review: boolean) => {
        calls.push(edits);
        const curr = solution.value;
        const status = { ...curr.status };
        for (const key of Object.keys(edits)) status[key] = edits[key].after;
        solution.next({ ...curr, ...(review ? { strategyReview: edits.S5.after } : { status }) });
        return {};
      },
      getStrategyReviewSyncMetadata: async () => undefined,
      saveStrategyReviewReconciliation: async () => {},
    };
    TestBed.configureTestingModule({
      declarations: [PlaygroundStepComponent, PlaygroundStepsComponent],
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
      imports: [CommonModule, RouterModule, FormsModule, CKEditorModule, TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'demo' }), queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: AuthService, useValue: { currentUser: user, getUserFromEmail: () => of([teammate]) } },
        { provide: SolutionService, useValue: db },
        { provide: ActivityService, useValue: { startEditing() {}, stopEditing() {}, beat() {} } },
        { provide: TimeService, useValue: { formatDate: () => 'Today' } },
        {
          provide: DataService,
          useValue: {
            createCkeditorUploadAdapter: () => ({
              upload: () => Promise.resolve({ default: location.origin + '/assets/img/gsl-logo.png' }),
              abort() {},
            }),
          },
        },
        { provide: AngularFirestore, useValue: { doc: () => ({ get: () => of(null) }) } },
        { provide: AngularFireFunctions, useValue: {} },
        { provide: AngularFireStorage, useValue: {} },
        {
          provide: PresenceService,
          useValue: {
            watchTypingUsers$: (key: string) => (key === 'solution-demo-room-general' ? chat : typing),
            watchOnlineUids$: () => of(new Set(['abc'])),
            setTyping() {},
            clearTyping() {},
          },
        },
        { provide: WorkspacePresenceService, useValue: { watch: () => visitors } },
        { provide: LanguageService, useValue: { languageChanges$: NEVER, currentLanguage: 'en' } },
        {
          provide: ChatContextService,
          useValue: { insertRequest$: NEVER, setContext() {}, updateStep() {}, clearContext() {} },
        },
        { provide: PlaygroundQuestionTemplateService, useValue: { watchForSolution: () => NEVER } },
        { provide: DiscussionNotificationsService, useValue: { watchUnread: () => notifications } },
      ],
    });
    const fixture = TestBed.createComponent(PlaygroundStepsComponent);

    fixture.detectChanges();
    return {
      fixture,
      solution,
      typing,
      chat,
      visitors,
      notifications,
      calls,
      db,
      page: fixture.componentInstance,
      step: fixture.componentInstance.playgroundStepComponents.first,
    };
  }
  afterEach(() => sessionStorage.removeItem('gsl:drafts:' + JSON.stringify(['abc', 'demo'])));

  it('discards stale evaluator suggestions and stops looking once selected', () => {
    const { page } = setup();
    const first = new Subject<any[]>();
    const second = new Subject<any[]>();
    TestBed.inject(AuthService).searchUsers = jasmine.createSpy().and.returnValues(first, second);
    page.evaluatorInviteInput = 'ar';
    page.onEvaluatorInviteInputChange();
    page.evaluatorInviteInput = 'alex';
    page.onEvaluatorInviteInputChange();
    expect(first.observed).toBeFalse();
    second.next([{email: 'alex@example.test'}]);
    page.selectEvaluatorSuggestion(page.evaluatorInviteSuggestions[0]);
    expect(second.observed).toBeFalse();
    expect(page.evaluatorInviteInput).toBe('alex@example.test');
    expect(page.showEvaluatorSuggestions).toBeFalse();
  });

  it('lets people read the original cards without switching steps or saving the draft', async () => {
    const { fixture, page, step, calls } = setup();
    await Promise.resolve();
    const root: HTMLElement = fixture.nativeElement;
    step.onEdit(0, 'Keep writing');
    root.querySelectorAll<HTMLButtonElement>('.poster-zoom')[2].click();
    fixture.detectChanges();
    const viewer = root.querySelector('dialog.step-poster') as HTMLDialogElement;
    expect(viewer.open).toBeTrue();
    expect(viewer.querySelector('img')?.getAttribute('src')).toContain('step-3.png');
    viewer.querySelector<HTMLButtonElement>('footer button:last-child')!.click();
    fixture.detectChanges();
    expect(viewer.querySelector('h2')?.textContent).toContain('Implementation');
    viewer.close();
    expect(page.currentIndexDisplay).toBe(0);
    expect(step.contentsArray[0]).toBe('Keep writing');
    expect(calls).toEqual([]);
    await step.flush();
  });

  it('opens one Studio tool at a time and keeps feedback, launch and review actions available', async () => {
    const { fixture, page, solution } = setup();
    await Promise.resolve();
    solution.next({ ...solution.value, strategyReview: 'Draft', strategyReviewSyncStatus: 'attention' });
    await page.goBackAndForthTimeLine(4);
    page.aiFeedbackText = 'Feedback';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.studio-tool').length).toBe(6);
    expect(root.querySelector('#studio-feedback .studio-ready')).toBeTruthy();
    expect(root.querySelector('[data-tool="website"]')?.getAttribute('href')).toContain(
      '/solution-launch/demo/site',
    );
    expect(root.querySelector('.studio-launch')?.getAttribute('href')).toContain('/solution-launch/demo');
    for (const tool of page.studioTools) {
      root.querySelector<HTMLButtonElement>('#studio-' + tool.id)!.click();
      fixture.detectChanges();
      expect(page.studioActivePanel).toBe(tool.id);
      expect(root.querySelectorAll('.studio-tool[aria-expanded="true"]').length).toBe(1);
      expect(root.querySelector('#studio-options')?.getAttribute('aria-labelledby')).toBe(
        'studio-' + tool.id,
      );
    }
    const review = spyOn(page.playgroundStepComponents.first, 'focusStrategySyncPanel');
    root.querySelector<HTMLButtonElement>('.studio-source button')!.click();
    expect(review).toHaveBeenCalled();
    expect(page.studioActivePanel).toBeNull();
  });

  it('shows activity from this roster only and drops a removed teammate immediately', async () => {
    const { fixture, page, step, visitors, chat, solution } = setup();
    await fixture.whenStable();
    visitors.next([
      { uid: 'abc', writing: { step: 1, question: 1 } },
      { uid: 'other', writing: { step: 1, question: 1 } },
      { uid: 'outsider', writing: { step: 1, question: 1 } },
    ]);
    chat.next([
      { uid: 'outsider', activity: 'discussion' },
      { uid: 'abc', activity: 'discussion' },
    ]);
    fixture.detectChanges();
    expect(page.teamStatus).toBe('2 of 2 here');
    expect(page.discussionTypingLabel).toBe('');
    expect(step.writers(0)).toBe('Sam');
    chat.next([{ uid: 'other', activity: 'discussion' }]);
    expect(page.discussionTypingLabel).toContain('Sam');
    solution.next({ ...solution.value, participants: ['alex@example.org'] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.teamStatus).toBe('1 of 1 here');
    expect(step.writers(0)).toBe('');
    expect(page.discussionTypingLabel).toBe('');
  });

  it('keeps the current step on failed saves when following another writer', async () => {
    const { fixture, page, visitors, step, db } = setup();
    fixture.autoDetectChanges();
    await fixture.whenStable();
    visitors.next([{ uid: 'other', writing: { step: 4, question: 14 } }]);
    step.onEdit(0, 'Unsaved draft');
    const save = spyOn(db, 'savePlaygroundChanges').and.rejectWith(new Error('offline'));
    await page.followWriter(page.primaryWriter);
    expect(page.currentIndexDisplay).toBe(0);
    expect(step.contentsArray[0]).toBe('Unsaved draft');
    save.and.resolveTo({});
    await page.followWriter(page.primaryWriter);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.currentIndexDisplay).toBe(3);
    fixture.detectChanges();
    await new Promise(requestAnimationFrame);
    expect(document.getElementById('answer-13')).toBeTruthy();
    expect(page.activeQuestion).toBe(13);
  });

  it('jumps to an unread team room in one click with a return path to the current step', async () => {
    const { fixture, page, notifications } = setup();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    await fixture.whenStable();
    notifications.next([
      { sourceDocPath: 'solutions/demo', notificationKind: 'community-comment' },
      { sourceDocPath: 'solutions/another' },
      { sourceDocPath: 'solutions/demo/discussionRooms/research', messageId: 'notes' },
    ]);
    fixture.detectChanges();
    expect(page.discussionUnreadCount).toBe(1);
    fixture.nativeElement.querySelector('[data-testid=team-discussion-open]').click();
    expect(navigate).toHaveBeenCalledWith(['/full-discussion', 'demo'], {
      queryParams: { returnTo: '/playground-steps/demo?step=0', room: 'research', messageId: 'notes' },
    });
  });

  it('drops stale typing while another tab remains open', () => {
    const sessions = {
      other: { a: { at: 9700, step: 4, question: 2 }, b: { at: 9900, step: 0, question: 0 } },
    };
    const peers = new Set(['other']);
    expect(currentVisitors(sessions, peers, 10000)[0].writing?.question).toBe(2);
    expect(currentVisitors(sessions, peers, 16000)[0].writing).toBeUndefined();
  });

  it('shows the five steps and applies updates to other questions while typing', async () => {
    const { fixture, step, solution, calls, typing } = setup();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.solution-step-card').length).toBe(5);
    step.onEdit(0, 'New paragraph');
    typing.next([
      { uid: 'other', displayName: 'Sam', activity: 'solution', locationLabel: 'Étape 1 · Question 1' },
    ]);
    solution.next({ ...solution.value, status: { ...solution.value.status, 'S1-B': 'Another answer' } });
    fixture.detectChanges();
    expect(step.writers(0)).toBe('Sam');
    expect(step.writers(1)).toBe('');
    expect(step.contentsArray.slice(0, 2)).toEqual(['New paragraph', 'Another answer']);
    expect(await step.flush()).toBeTrue();
    expect(Object.keys(calls[0])).toEqual(['S1-A']);
    expect(await step.flush()).toBeTrue();
    expect(calls.length).toBe(1);
  });

  it('blocks navigation on conflicting edits and allows the shared version to be chosen', async () => {
    const { step, page, solution, calls } = setup();
    await Promise.resolve();
    step.onEdit(0, 'Mine');
    solution.next({ ...solution.value, status: { 'S1-A': 'Theirs' } });
    await page.goBackAndForthTimeLine(1);
    expect(page.currentIndexDisplay).toBe(0);
    expect(step.contentsArray[0]).toBe('Mine');
    expect(step.conflicts.get(0)).toBe('Theirs');
    expect(calls.length).toBe(0);
    step.resolveEdit(0, false);
    expect(step.contentsArray[0]).toBe('Theirs');
    await page.goBackAndForthTimeLine(1);
    expect(page.currentIndexDisplay).toBe(1);
  });

  it('rechecks the latest team version before replacing it with the local draft', async () => {
    const { step, solution, calls } = setup();
    await Promise.resolve();
    step.onEdit(0, 'Mine');
    solution.next({ ...solution.value, status: { 'S1-A': 'Theirs' } });
    step.resolveEdit(0, true);
    await step.flush();
    expect(calls[0]['S1-A']).toEqual({ before: 'Theirs', after: 'Mine' });
  });

  it('keeps a newer edit dirty while a previous save is in flight', async () => {
    const { step, db } = setup();
    await Promise.resolve();
    let resolve!: (value: {}) => void;
    const first = new Promise<{}>((done) => (resolve = done));
    const save = spyOn(db, 'savePlaygroundChanges').and.returnValues(first, Promise.resolve({}));
    step.onEdit(0, 'A');
    const request = step.flush();
    step.onEdit(0, 'B');
    resolve({});
    expect(await request).toBeTrue();
    expect(save.calls.count()).toBe(2);
    expect(save.calls.mostRecent().args[1]['S1-A']).toEqual({ before: 'A', after: 'B' });
    expect(step.staticContentArray[0]).toBe('B');
  });

  it('does not advance on failure or during an image upload', async () => {
    const { step, db, page } = setup();
    await Promise.resolve();
    step.onEdit(1, 'Typed offline');
    step.uploading.add(1);
    expect(await page.canLeave()).toBeFalse();
    step.uploading.clear();
    const save = spyOn(db, 'savePlaygroundChanges').and.rejectWith(new Error('offline'));
    expect(await page.canLeave()).toBeFalse();
    expect(step.saveError).toBeTrue();
    save.and.resolveTo({});
    expect(await page.canLeave()).toBeTrue();
    expect(step.saveError).toBeFalse();
  });

  it('batches continuous changes and makes one save after a pause', async () => {
    const { step, calls } = setup();
    await Promise.resolve();
    jasmine.clock().install();
    try {
      step.onEdit(0, 'a');
      jasmine.clock().tick(1800);
      step.onEdit(0, 'ab');
      jasmine.clock().tick(2200);
      expect(calls.length).toBe(0);
      jasmine.clock().tick(400);
      expect(calls.length).toBe(1);
      await step.flush();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
