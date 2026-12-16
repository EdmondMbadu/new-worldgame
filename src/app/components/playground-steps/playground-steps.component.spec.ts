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
import { StrategyUpdatesComponent } from '../playground-step/strategy-updates.component';
import type { StudioContent } from './studio-content';
import { createStrategyReviewSyncMetadata, reconcileStrategyReview } from '../../utils/strategy-review-sync';
import { PlaygroundStepComponent } from '../playground-step/playground-step.component';
import { PlaygroundStepsComponent } from './playground-steps.component';
import { DeckFilesComponent } from './deck-files.component';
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
import { SolutionFormattingPipe } from '../../utils/solution-text-format';

describe('Collaborative writing', () => {
  function setup(loadProfiles?: (emails: string[]) => Promise<any[]>) {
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
      submitPreviewSolution: async (_id: string, _content: string) => {},
      getStrategyReviewSyncMetadata: async () => undefined,
      saveStrategyReviewReconciliation: async () => {},
    };
    TestBed.configureTestingModule({
      declarations: [PlaygroundStepComponent, PlaygroundStepsComponent],
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
      imports: [StrategyUpdatesComponent, SolutionFormattingPipe, DeckFilesComponent, CommonModule, RouterModule, FormsModule, CKEditorModule, TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'demo' }), queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: AuthService, useValue: {
          currentUser: user,
          getUserFromEmail: () => of([teammate]),
          getUsersByEmailsOnce: loadProfiles ?? (async () => [teammate]),
        } },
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

  async function openReview(status: Record<string, string>, draft: string, base?: Record<string, string>) {
    const { fixture, solution, db, page } = setup();
    const metadata = base && createStrategyReviewSyncMetadata(base, 'generated');
    spyOn(db, 'getStrategyReviewSyncMetadata').and.resolveTo(metadata as any);
    const persist = spyOn(db, 'saveStrategyReviewReconciliation').and.resolveTo();
    await fixture.whenStable();
    solution.next({ ...solution.value, status, strategyReview: draft, strategyReviewSyncMetadata: metadata });
    await page.goBackAndForthTimeLine(4);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const writer = page.playgroundStepComponents.first;
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector<HTMLDialogElement>('app-strategy-updates dialog')!;
    persist.calls.reset();
    const click = async (selector: string) => {
      root.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await click('.review-banner button');
    expect(dialog.open).toBeTrue();
    return { fixture, solution, writer, dialog, persist, click, root, db };
  }

  it('previews two missing sections, saves them together, and keeps the source answers intact', async () => {
    const opening = '<p style="text-align:center;"><span style="font-size:18pt;font-family:Georgia, serif;">Opening notes</span></p>';
    const draft = opening + '<h1>Implementation</h1><p>Our pilot.</p>';
    const plan = Array.from({length: 45}, (_, i) => '<p>Paragraph ' + i + '</p>').join('');
    const status = { 'S2-B': '<p>Measure success.</p>', 'S3-B': plan };
    const { dialog, persist, writer, click, root } = await openReview(status, draft);
    expect(dialog.querySelectorAll('article').length).toBe(2);
    expect(dialog.querySelectorAll('input:checked').length).toBe(2);
    expect(dialog.querySelector('[value=combine]')).toBeNull();
    expect(dialog.textContent).not.toContain('Paragraph 44');
    await click('[data-section=S3] .read');
    expect(dialog.textContent).toContain('Paragraph 44');
    await click('.preview-button');
    expect(dialog.querySelector('.preview')?.textContent).toContain('Opening notes');
    expect(getComputedStyle(dialog.querySelector('.preview p')!).textAlign).toBe('center');
    const enlarged = dialog.querySelector('.preview p span')!;
    expect(getComputedStyle(enlarged).fontSize).toBe('24px');
    expect(getComputedStyle(enlarged).fontFamily).toContain('Georgia');
    expect(dialog.querySelector('.preview')?.textContent).toContain('Paragraph 44');
    const preview = dialog.querySelector('.preview')!.textContent || '';
    expect(writer.strategyReview).toBe(draft);
    expect(persist).not.toHaveBeenCalled();
    await click('app-strategy-updates footer .primary');
    expect(persist).toHaveBeenCalledTimes(1);
    const [, html, metadata, options] = persist.calls.mostRecent().args as any[];
    expect(html).toContain(opening);
    const result = document.createElement('div');
    result.innerHTML = html;
    expect(result.textContent).toBe(preview);
    expect(html.indexOf('Measure success.')).toBeLessThan(html.indexOf('Paragraph 0'));
    expect(html.indexOf('Paragraph 44')).toBeLessThan(html.indexOf('Our pilot.'));
    expect(metadata.pendingConflictStepKeys).toEqual([]);
    expect(options.previousReview).toBe(draft);
    expect(options.expectedPendingSteps).toEqual(['S2','S3']);
    expect(writer.currentSolution.status).toEqual(status);
    expect(writer.strategyReview).toBe(html);
    expect(writer.canRestorePreviousStrategyReview).toBeTrue();
    expect(writer.strategyConflicts).toEqual([]);
    expect(dialog.open).toBeFalse();
    expect(root.querySelector('.review-banner')).toBeNull();
  });

  it('previews the merged draft even from the reference tab and lets a failed preview retry', async () => {
    const { db, writer, click, root } = await openReview({ 'S3-B': '<p>New plan</p>' }, '<p>Opening notes</p>');
    const submit = spyOn(db, 'submitPreviewSolution').and.rejectWith(new Error('offline'));
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    await click('app-strategy-updates footer .primary');
    await click('.switch-draft button:last-child');
    expect(writer.defaultReviewSelected).toBeTrue();
    await click('.finish .primary');
    const preview = 'dialog[aria-labelledby="preview-draft-title"]';
    await click(preview + ' .primary');
    expect(root.querySelector(preview + ' [role="alert"]')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
    submit.and.resolveTo();
    await click(preview + ' .primary');
    expect(submit).toHaveBeenCalledWith('demo', writer.strategyReview);
    expect(writer.strategyReview).toContain('Opening notes');
    expect(writer.strategyReview).toContain('New plan');
    expect(navigate).toHaveBeenCalledWith(['/solution-preview', 'demo']);
  });

  it('can leave out a new section and cancel a preview without saving', async () => {
    const {writer, dialog, persist, click} = await openReview({'S2-B':'<p>Goals</p>', 'S3-B':'<p>Budget</p>'}, '<p>Draft</p>');
    await click('[data-section=S3] [value=keep-review]');
    await click('.preview-button');
    expect(dialog.querySelector('.preview')?.textContent).not.toContain('Budget');
    await click('.preview-button');
    expect(dialog.querySelector<HTMLInputElement>('[data-section=S3] [value=keep-review]')?.checked).toBeTrue();
    await click('app-strategy-updates .close');
    expect(dialog.open).toBeFalse();
    expect(persist).not.toHaveBeenCalled();
    expect(writer.strategyReview).toBe('<p>Draft</p>');
    expect(writer.strategyConflicts.length).toBe(2);
  });

  it('combines only updated answers and leaves undecided sections for later', async () => {
    const base = {'S2-A':'Before', 'S3-A':'Original', 'S3-B':'Old plan'};
    const status = {...base, 'S2-A':'After', 'S3-B':'<p>New plan</p>'};
    const draft = '<h1>Preferred State</h1><p>My wording</p><h1>Plan</h1><p>Original</p><p>My plan</p>';
    const {writer, dialog, click, persist} = await openReview(status, draft, base);
    expect(dialog.querySelector<HTMLButtonElement>('footer .primary')?.disabled).toBeTrue();
    await click('[data-section=S3] [value=combine]');
    await click('.preview-button');
    const text = dialog.querySelector('.preview')?.textContent || '';
    expect(text).toContain('My plan');
    expect(text).toContain('New plan');
    expect(text.match(/Original/g)?.length).toBe(1);
    expect(text).not.toContain('After');
    await click('app-strategy-updates footer .primary');
    const [, html, metadata, options] = persist.calls.mostRecent().args as any[];
    expect(options.remainingConflictCount).toBe(1);
    expect(options.syncStatus).toBe('attention');
    expect(reconcileStrategyReview(status, html, metadata).conflicts.map(c => c.stepKey)).toEqual(['S2']);
    expect(writer.strategyConflicts.map(c => c.stepKey)).toEqual(['S2']);
    await click('.review-banner button');
    await click('[data-section=S2] [value=use-steps]');
    await click('app-strategy-updates footer .primary');
    expect(writer.strategyReview).toContain('After');
    expect(writer.strategyReview).not.toContain('My wording');
    expect(writer.strategyReview).toContain('My plan');
    expect(writer.currentSolution.strategyReviewPreviousRevision?.review).toBe(draft);
    expect((persist.calls.mostRecent().args as any[])[3].preserveRecoveryRevision).toBeTrue();
  });

  it('preserves choices after a failed save and safely retries', async () => {
    const {dialog, writer, click, persist} = await openReview({'S3-B':'<p>New plan</p>'}, '<p>Draft</p>');
    persist.and.rejectWith(new Error('offline'));
    await click('app-strategy-updates footer .primary');
    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('[role=alert]')).toBeTruthy();
    expect(writer.strategyReview).toBe('<p>Draft</p>');
    persist.and.resolveTo();
    await click('app-strategy-updates footer .primary');
    expect(writer.strategyReview).toContain('New plan');
    expect(dialog.open).toBeFalse();
  });

  it('invalidates the preview when a teammate changes the draft', async () => {
    const { fixture, solution, writer, dialog, click, persist } = await openReview({'S3-B':'<p>New plan</p>'}, '<p>Draft</p>');
    await click('.preview-button');
    solution.next({...writer.currentSolution, strategyReview:'<p>Teammate version</p>'});
    fixture.detectChanges();
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('team updated');
    expect(dialog.querySelector('footer .primary')?.textContent).toContain('Close');
    expect(writer.strategyReview).toContain('Teammate version');
    expect(persist).not.toHaveBeenCalled();
  });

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

  async function setupDownload() {
    const { fixture, page, solution } = setup();
    await fixture.whenStable();
    const status = { 'S1-A': '<p>Original evidence</p>', 'S4-A': '<p>Test budget</p>' };
    solution.next({ ...solution.value, status, strategyReview: '<p>Team proposal</p>',
      strategyReviewSyncMetadata: createStrategyReviewSyncMetadata(status, 'kept-review') });
    await page.goBackAndForthTimeLine(4);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector<HTMLDialogElement>('#studio-download')!;
    root.querySelector<HTMLButtonElement>('#studio-export')!.click();
    fixture.detectChanges();
    return {fixture, page, dialog, writer:page.playgroundStepComponents.first};
  }

  it('offers four direct downloads, including a draft with a visible warning when older than the answers', async () => {
    const { fixture, page, dialog, writer } = await setupDownload();
    expect(dialog.open).toBeTrue();
    page.currentSolution.strategyReviewSyncStatus = 'attention';
    fixture.detectChanges();
    expect(dialog.querySelector('.download-note')?.textContent).toContain('newer edits');
    const download = spyOn(page, 'downloadWork').and.resolveTo();
    for (const scope of page.exportScopes) {
      for (const format of page.exportFormats) {
        dialog.querySelector<HTMLButtonElement>('[data-export="' + scope + '-' + format + '"]')!.click();
        expect(download).toHaveBeenCalledWith(scope, format);
      }
    }
    expect(download).toHaveBeenCalledTimes(4);
    const review = spyOn(writer, 'focusStrategySyncPanel');
    dialog.querySelector<HTMLButtonElement>('.download-note button')!.click();
    expect(dialog.open).toBeFalse();
    expect(review).toHaveBeenCalled();
  });

  it('uses the latest saved review, keeps the two scopes separate and guards against duplicate clicks', async () => {
    const { page, writer } = await setupDownload();
    const trigger = spyOn<any>(page, 'triggerDownload');
    const word = spyOn<any>(page, 'buildStudioWordBlocks').and.callThrough();
    writer.onEdit(0, '<p>My last edit</p>');
    const first = page.downloadWork('draft','docx');
    await page.downloadWork('complete','pdf');
    await first;
    expect(trigger).toHaveBeenCalledTimes(1);
    expect((word.calls.mostRecent().args[0] as StudioContent).root.textContent).toBe('My last edit');
    expect(trigger.calls.mostRecent().args[1]).toBe('solar-power-for-rural-clinics.docx');
    await page.downloadWork('complete','docx');
    const combined = (word.calls.mostRecent().args[0] as StudioContent).root.textContent;
    expect(combined).toContain('Original evidence');
    expect(combined).toContain('Test budget');
    expect(combined).toContain('My last edit');
    expect(combined).not.toContain('Ask Bucky');
    expect(trigger.calls.mostRecent().args[1]).toBe('solar-power-for-rural-clinics-complete-work.docx');
  });

  it('keeps all answers downloadable with an empty Step 5 and never relabels them as the draft', async () => {
    const { fixture, page, dialog, writer } = await setupDownload();
    writer.strategyReview = '<p>&nbsp;</p>';
    fixture.detectChanges();
    expect(dialog.querySelector<HTMLButtonElement>('[data-export="draft-pdf"]')!.disabled).toBeTrue();
    expect(dialog.querySelector<HTMLButtonElement>('[data-export="complete-pdf"]')!.disabled).toBeFalse();
    expect(page.canExportDraft).toBeFalse();
    writer.strategyReview = '<figure><img src="/assets/img/gsl-logo.png"></figure>';
    expect(page.canExportDraft).toBeTrue();
  });

  it('blocks an unsafe export, explains the failure and allows a retry', async () => {
    const { page, writer } = await setupDownload();
    const save = spyOn(writer, 'canLeave').and.resolveTo(false);
    const trigger = spyOn<any>(page, 'triggerDownload');
    await page.downloadWork('draft','pdf');
    expect(trigger).not.toHaveBeenCalled();
    expect(page.downloadError).toBeTrue();
    expect(page.downloadId).toBe('');
    save.and.resolveTo(true);
    await page.downloadWork('draft','pdf');
    expect(trigger).toHaveBeenCalledTimes(1);
    expect((trigger.calls.mostRecent().args[0] as Blob).type).toBe('application/pdf');
    expect(page.downloadError).toBeFalse();
  });

  it('allows prompt edits and returning to preview without starting a new generation', async () => {
    const { fixture, page } = setup();
    const generate = spyOn(page, 'generateInfographic');
    page.infographicImageUrl = '/assets/img/gsl-logo.png';
    page.visualDirection = 'Focus on the clinic.';
    page.toggleStudio('infographic');
    fixture.detectChanges();
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('#studio-options');
    const edit = () => {
      dialog.querySelector<HTMLButtonElement>('footer button.tool-link')!.click();
      fixture.detectChanges();
    };
    edit();
    const input = dialog.querySelector<HTMLTextAreaElement>('#visual-direction')!;
    expect(input.maxLength).toBe(page.directionLimit);
    const idea = dialog.querySelector<HTMLButtonElement>('.direction-ideas button')!;
    idea.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('Focus on the clinic.\n' + idea.title);
    expect(idea.disabled).toBeTrue();
    const changes = input.value;
    dialog.querySelector<HTMLButtonElement>('.media-body button.tool-link')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('.artboard img')).toBeTruthy();
    edit();
    expect(page.visualDirection).toBe(changes);
    expect(generate).not.toHaveBeenCalled();
  });

  it('previews and saves one local copy of the infographic across Studio visits', async () => {
    const { fixture, page } = setup();
    const url = 'https://example.org/strategy.png';
    const png = await (await fetch('/assets/img/gsl-logo.png')).blob();
    const fetchImage = spyOn(window, 'fetch').and.resolveTo(new Response(png));
    const revoke = spyOn(URL, 'revokeObjectURL').and.callThrough();
    page.toggleStudio('infographic');
    await page.loadInfographic(url);
    const original = page.infographicFile!.href;
    expect(original).toMatch(/^blob:/);
    for (let visit = 0; visit < 2; visit++) {
      fixture.detectChanges();
      const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('#studio-options');
      expect(dialog.querySelector('img[referrerpolicy]')?.getAttribute('src')).toBe(original);
      const save = dialog.querySelector<HTMLAnchorElement>('a[download]')!;
      expect(save.href).toBe(original);
      expect(save.download).toMatch(/-infographic\.png$/);
      page.closeStudioTool();
      fixture.detectChanges();
      page.toggleStudio('infographic');
    }
    expect(fetchImage).toHaveBeenCalledTimes(1);
    expect(revoke).not.toHaveBeenCalledWith(original);
    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith(original);
  });

  it('lets people reload a saved image after a network failure without requesting another generation', async () => {
    const { page, fixture } = setup();
    const url = 'https://example.org/strategy.jpg';
    const generate = spyOn(page, 'generateInfographic');
    spyOn(window, 'fetch').and.returnValues(
      Promise.resolve(new Response('bad gateway', { status: 502 })),
      Promise.resolve(new Response(new Blob(['fixture'], {type: 'image/jpeg'}))),
    );
    await page.loadInfographic(url);
    expect(page.infographicImageUrl).toBe(url);
    expect(page.infographicFile).toBeUndefined();
    expect(page.infographicError).toContain('Retry');
    await page.loadInfographic(url);
    expect(page.infographicFile?.filename).toMatch(/-infographic\.jpg$/);
    expect(page.infographicLoading).toBeFalse();
    expect(page.infographicError).toBe('');
    expect(generate).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('reopens the latest generated deck for this solution and allows links inside the dialog', async () => {
    const { fixture, page, solution } = setup();
    const url = (path: string) => 'https://firebasestorage.googleapis.com/v0/b/example/o/' +
      encodeURIComponent('ai-presentations/user/' + path + '.pptx') + '?alt=media';
    const current = url('demo/newer');
    const metadata = jasmine.createSpy().and.returnValue(of({
      pptxDownloadURL: current, slides: [{}, {}], googleSlidesEditUrl: 'https://docs.google.com/',
    }));
    page.data.getPresentationById = metadata;
    solution.next({ ...solution.value, documents: [
      { dateSorted: 4, downloadURL: url('elsewhere/other') },
      { dateSorted: 3, downloadURL: 'https://example.org/upload.pptx' },
      { dateSorted: 2, downloadURL: current, name: 'Latest' },
      { dateSorted: 1, downloadURL: url('demo/older') },
    ] });
    await page.goBackAndForthTimeLine(4);
    fixture.detectChanges();
    await fixture.whenStable();
    page.toggleStudio('presentation');
    fixture.detectChanges();
    expect(metadata).toHaveBeenCalledOnceWith('demo', 'newer');
    expect(page.presentationPptxUrl).toBe(current);
    expect(page.presentationCount).toBe(2);
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('#studio-options');
    expect(dialog.querySelector('app-deck-files')?.textContent).toContain('PDF');
    const link = dialog.querySelector<HTMLAnchorElement>('.deck-files > a')!;
    link.removeAttribute('href');
    expect(link.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }))).toBeTrue();
    expect(dialog.open).toBeTrue();
    dialog.click();
    expect(dialog.open).toBeFalse();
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
    expect(Array.from(root.querySelectorAll('.launch-links a'), a => a.getAttribute('href'))).toEqual(
      ['fund', 'partner', 'reach'].map(lane => '/solution-launch/demo/' + lane),
    );
    const studio = root.querySelector<HTMLDialogElement>('#studio-options')!;
    for (const tool of page.studioTools.filter(tool => tool.id !== 'export')) {
      root.querySelector<HTMLButtonElement>('#studio-' + tool.id)!.click();
      fixture.detectChanges();
      expect(studio.open).toBeTrue();
      expect(page.studioActivePanel).toBe(tool.id);
      expect(root.querySelectorAll('.studio-tool[aria-expanded="true"]').length).toBe(1);
      expect(root.querySelector('#studio-options')?.getAttribute('aria-labelledby')).toBe(
        'studio-' + tool.id,
      );
      if (tool.id === 'report') {
        expect(studio.querySelectorAll('.format-list button').length).toBe(page.reportTypes.length);
        const writer = page.playgroundStepComponents.first;
        spyOn(writer, 'canLeave').and.resolveTo(false);
        const send = spyOn(page, 'generateReport');
        await page.createStudioResult();
        expect(send).not.toHaveBeenCalled();
        expect(page.studioSaveError).toBeTruthy();
      }
      studio.querySelector<HTMLButtonElement>('.tool-close')!.click();
      fixture.detectChanges();
      expect(studio.open).toBeFalse();
      expect(page.studioActivePanel).toBeNull();
    }
    const review = spyOn(page.playgroundStepComponents.first, 'focusStrategySyncPanel');
    root.querySelector<HTMLButtonElement>('.studio-source button')!.click();
    expect(review).toHaveBeenCalled();
    expect(page.studioActivePanel).toBeNull();
  });

  it('opens Team on the first click while profiles load and keeps it open during roster changes', async () => {
    let resolve!: (users: any[]) => void;
    const load = jasmine.createSpy('profiles').and.callFake(() => new Promise<any[]>(done => resolve = done));
    const { fixture, page, solution, visitors } = setup(load);
    const root: HTMLElement = fixture.nativeElement;
    const trigger = root.querySelector<HTMLButtonElement>('.team-trigger')!;
    const panel = root.querySelector<HTMLElement>('.team-popover')!;
    expect(trigger.closest('.team-anchor')?.hasAttribute('hidden')).toBeFalse();
    trigger.querySelector('.chevron')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(panel.hidden).toBeFalse();
    expect(panel.textContent).toContain('Loading…');
    expect(load).toHaveBeenCalledOnceWith(['sam@example.org']);
    resolve([{ firstName: 'Sam', email: 'sam@example.org', uid: 'other' }]);
    await fixture.whenStable();
    visitors.next([{ uid: 'other', writing: { step: 1, question: 1 } }]);
    solution.next({ ...solution.value, roles: { teamLeader: 'sam@example.org' } });
    fixture.detectChanges();
    expect(panel.textContent).toContain('Sam');
    expect(panel.textContent).toContain('Team lead');
    expect(panel.querySelector('.writer-link')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    solution.next({ ...solution.value, participants: [...solution.value.participants, 'lee@example.org', 'new@example.org'] });
    fixture.detectChanges();
    expect(load.calls.mostRecent().args[0]).toEqual(['lee@example.org', 'new@example.org']);
    expect(panel.hidden).toBeFalse();
    expect(panel.textContent).toContain('Sam');
    const stale = resolve;
    solution.next({ ...solution.value, participants: ['sam@example.org'] });
    stale([{ firstName: 'Lee', email: 'lee@example.org', uid: 'new' }]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.teamAccess).toBeFalse();
    expect(panel.hidden).toBeTrue();
    expect(page.orderedTeam).toEqual([]);
    expect(page.teamMembers.map(m => m.email)).toEqual(['sam@example.org']);
  });

  it('keeps the Team button usable and closes the panel on toggle, Escape, close or an outside click', async () => {
    const { fixture } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const trigger = root.querySelector<HTMLButtonElement>('.team-trigger')!;
    const panel = root.querySelector<HTMLElement>('.team-popover')!;
    for (const close of [
      () => trigger.click(),
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
      () => root.querySelector<HTMLButtonElement>('.team-close')!.click(),
      () => document.body.click(),
    ]) {
      trigger.click();
      fixture.detectChanges();
      expect(trigger.inert).toBeFalse();
      expect(panel.hidden).toBeFalse();
      expect(getComputedStyle(panel).opacity).toBe('1');
      panel.querySelector('h2')!.click();
      fixture.detectChanges();
      expect(panel.hidden).toBeFalse();
      close();
      fixture.detectChanges();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(panel.hidden).toBeTrue();
    }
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

  it('edits point size, font and alignment through save, reopen and reset', async () => {
    const { fixture, step, solution } = setup();
    await fixture.whenStable();
    const { default: Editor } = await import('ckeditor5-custom-build/build/ckeditor');
    const host = document.createElement('div');
    host.style.width = '680px';
    document.body.append(host);
    const initial = step.contentsArray[0];
    const editor = await Editor.create(initial, step.editorConfig);
    try {
      host.append(editor.ui.view.element!);
      step.onReady(editor, 0);
      editor.ui.update();
      const button = host.querySelector<HTMLButtonElement>('button[data-cke-tooltip-text="Align center"]')!;
      expect(button).withContext('Center should be in the main toolbar').toBeTruthy();
      const input = host.querySelector<HTMLInputElement>('.type-tools input')!;
      const family = host.querySelector<HTMLButtonElement>('.type-tools [role=combobox]')!;
      const menu = host.querySelector<HTMLElement>('.type-tools [role=listbox]')!;
      const options = menu.querySelectorAll<HTMLElement>('[role=option]');
      const fontKey = (key: string) => family.dispatchEvent(new KeyboardEvent('keydown', { key }));
      const [minus, plus] = Array.from(host.querySelectorAll<HTMLButtonElement>('.type-tools > button'));
      const toolbarSelection = () => {
        const text: string[] = [];
        CSS.highlights.forEach((highlight, name) => {
          if (name === 'gsl-editor-selection') highlight.forEach(range => text.push(range.toString()));
        });
        return text.join('');
      };
      const resize = (value: string, key = 'Enter') => {
        input.focus();
        input.value = value;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new KeyboardEvent('keydown', { key }));
      };
      editor.execute('selectAll');
      family.click();
      expect(menu.hidden).toBeFalse();
      expect(options[0].textContent).toBe('DM Sans');
      expect(options[0].getAttribute('aria-selected')).toBe('true');
      expect(options[2].style.fontFamily).toContain('Georgia');
      fontKey('ArrowDown');
      expect(family.getAttribute('aria-activedescendant')).toBe(options[1].id);
      fontKey('Escape');
      expect(menu.hidden).toBeTrue();
      expect(editor.getData()).toBe(initial);
      if (CSS.highlights) {
        const text = host.querySelector('.ck-editor__editable')!.textContent;
        family.click();
        expect(toolbarSelection()).toBe(text);
        input.focus();
        expect(menu.hidden).toBeTrue();
        expect(toolbarSelection()).toBe(text);
        expect(editor.getData()).toBe(initial);
      }
      resize('12');
      if (CSS.highlights) expect(toolbarSelection()).toBe('');
      expect(editor.getData()).toContain('font-size:12pt');
      plus.click();
      expect(input.value).toBe('13');
      family.click();
      fontKey('g');
      fontKey('Enter');
      expect(menu.hidden).toBeTrue();
      expect(options[2].getAttribute('aria-selected')).toBe('true');
      button.click();
      step.onEdit(0, editor.getData());
      expect(await step.flush()).toBeTrue();
      const saved = solution.value.status['S1-A'];
      expect(saved).toMatch(/text-align:\s*center/);
      expect(saved).toContain('font-size:13pt');
      expect(saved).toContain('font-family:Georgia, serif');
      editor.setData(initial);
      editor.setData(saved);
      expect(editor.commands.get('alignment')?.value).toBe('center');
      expect(editor.getData()).toBe(saved);
      editor.execute('selectAll');
      expect(family.textContent).toBe('Georgia');
      minus.click();
      expect(input.value).toBe('12');
      editor.execute('undo');
      expect(input.value).toBe('13');
      resize('999');
      resize('25', 'Escape');
      expect(editor.getData()).toBe(saved);
      resize('');
      family.click();
      options[0].click();
      button.click();
      expect(editor.getData()).toBe(initial);
      editor.setData('<p><span class="text-big">Legacy size</span></p>');
      expect(editor.getData()).toContain('class="text-big"');
      editor.enableReadOnlyMode('review');
      expect([minus, plus, family, input].every(control => control.disabled)).toBeTrue();
    } finally {
      await editor.destroy();
      host.remove();
    }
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
