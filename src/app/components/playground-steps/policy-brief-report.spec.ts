import { of, Subject } from 'rxjs';
import { PlaygroundStepsComponent } from './playground-steps.component';
import fixture from '../../../../functions/test/fixtures/policy-brief.json';
import packageFixture from '../../../../functions/test/fixtures/policy-package.json';
import { POLICY_BRIEF_SOURCE_LIMIT } from '../../../../functions/src/shared/policy-brief';

describe('Policy brief report integration', () => {
  let component: PlaygroundStepsComponent;
  let updates: Subject<any>;
  let set: jasmine.Spy;

  beforeEach(() => {
    spyOn(PlaygroundStepsComponent.prototype as any, 'initializeLanguageSupport').and.stub();
    updates = new Subject();
    set = jasmine.createSpy('set').and.resolveTo();
    component = new PlaygroundStepsComponent(
      { currentUser: { uid: 'author' } } as any,
      { snapshot: { paramMap: { get: () => 'solution' }, queryParamMap: { get: () => null } } } as any,
      { getSolution: () => of(undefined) } as any,
      {} as any, {} as any, {} as any, {} as any,
      { createId: () => 'request', doc: () => ({ valueChanges: () => updates, set }) } as any,
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );
    component.currentSolution = { title: 'Clinic power', solutionId: 'solution' };
    component.currentDraftText = 'The edited strategy proposes a costed clinic energy pilot.';
    spyOn(component as any, 'getReportPeopleMetadata').and.returnValue({ label: 'Team', value: 'Clinic team' });
  });

  afterEach(() => {
    (component as any).reportDocSub?.unsubscribe();
    (component as any).solutionSub?.unsubscribe();
    (component as any).aiFeedbackDocSub?.unsubscribe();
    (component as any).presentationRequestSub?.unsubscribe();
    (component as any).infographicDocSub?.unsubscribe();
  });

  it('places Policy Brief third in the primary list and selects its dedicated instructions', () => {
    const primary = component.getPrimaryReports();
    expect(primary[2].id).toBe('policy-brief');
    expect(component.getSuggestedReports().some((r) => r.id === 'policy-brief')).toBeFalse();
    component.selectReportType(primary[2]);
    expect(component.reportInstruction).toContain('Compare the status quo');
  });

  it('sends structured source and audience context to the policy-specific server path', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    component.policyBriefContext = { audience: 'City council', jurisdiction: 'Example city', decision: 'Authorize assessment' };
    await component.generateReport();
    const payload = set.calls.mostRecent().args[0];
    expect(payload.reportTypeId).toBe('policy-brief');
    expect(payload.solutionId).toBe('solution');
    expect(payload.launchOrder).toMatch(/^solution:/);
    expect(payload.policyBriefRequest.context).toEqual(component.policyBriefContext);
    expect(payload.policyBriefRequest.source).toContain(component.currentDraftText);
    expect(payload.policyBriefRequest.authors).toBe('Clinic team');
    expect(payload.policyBriefRequest.scope).toEqual({ mode: 'whole-strategy', focus: '' });
    updates.next({ status: { state: 'PROCESSING', message: 'Researching policy context…' } });
    expect(component.reportStatus).toBe('Researching policy context…');
  });

  it('requires a component description before sending a focused request', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    component.policyBriefScope = 'selected-component';
    await component.generateReport();
    expect(set).not.toHaveBeenCalled();
    expect(component.reportError).toContain('Enter the component');
    component.policyBriefFocus = '  Clinic maintenance  ';
    await component.generateReport();
    expect(set.calls.mostRecent().args[0].policyBriefRequest.scope).toEqual({ mode: 'selected-component', focus: 'Clinic maintenance' });
  });

  it('retains policy and partner question IDs without duplicating the strategy review', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    component.currentSolution!.status = { 'S3-B': '<p>Fund maintenance.</p>', 'S4-D': '<p>Local energy team.</p>', S5: 'DUPLICATE REVIEW' };
    await component.generateReport();
    const source = set.calls.mostRecent().args[0].policyBriefRequest.source;
    expect(source).toContain('S3-B'); expect(source).toContain('Fund maintenance.');
    expect(source).toContain('S4-D'); expect(source).not.toContain('DUPLICATE REVIEW');
  });

  it('shows oversized source errors without starting a request', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    component.currentDraftText = 'x'.repeat(POLICY_BRIEF_SOURCE_LIMIT + 1);
    await component.generateReport();
    expect(set).not.toHaveBeenCalled(); expect(component.reportLoading).toBeFalse();
    expect(component.reportError).toContain('Nothing has been omitted automatically');
  });

  it('builds a large policy request once and sends all saved strategy material', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    component.currentDraftText = 'd'.repeat(170000) + ' FINAL STRATEGY MEASURE';
    component.currentSolution!.status = { 'S4-D': 'a'.repeat(167000) + ' FINAL IMPLEMENTATION PARTNER' };
    const build = spyOn(component as any, 'buildPolicyBriefRequest').and.callThrough();
    await component.generateReport();
    expect(build).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledTimes(1);
    const source = set.calls.mostRecent().args[0].policyBriefRequest.source;
    expect(source).toContain('FINAL STRATEGY MEASURE');
    expect(source).toContain('FINAL IMPLEMENTATION PARTNER');
  });

  it('does not request saved feedback for anonymous solution visitors', async () => {
    (component.auth as any).currentUser = null;
    const doc = spyOn((component as any).afs, 'doc').and.callThrough();
    await (component as any).loadSavedFeedback();
    expect(doc).not.toHaveBeenCalled();
  });

  it('pins the completed export format even after another format is selected', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    await component.generateReport();
    updates.next({ status: { state: 'COMPLETED' }, policyBrief: fixture });
    component.selectReportType(component.reportTypes.find((r) => r.id === 'business-plan')!);
    expect(component.getReportTypeForExport()?.id).toBe('policy-brief');
    expect((component as any).buildReportFileName('pdf')).toBe('clinic-power-policy-brief.pdf');
    expect((component as any).buildReportPdfInput().reportTypeId).toBe('policy-brief');
    expect(component.reportText).toContain(fixture.title);
  });

  it('rejects a completed response that lacks the checked document', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    await component.generateReport();
    updates.next({ status: { state: 'COMPLETED' }, response: 'Unvalidated narrative' });
    expect(component.reportText).toBe('');
    expect(component.reportError).toContain('incomplete');
    expect(component.reportLoading).toBeFalse();
  });

  it('keeps the generated whole-strategy scope attached to its result after the form changes', async () => {
    component.selectReportType(component.getPrimaryReports()[2]);
    await component.generateReport();
    updates.next({ status: { state: 'COMPLETED' }, policyBrief: packageFixture });
    component.policyBriefScope = 'selected-component'; component.policyBriefFocus = 'Maintenance';
    expect(component.policyBrief?.strategy?.scope.mode).toBe('whole-strategy');
    expect(component.reportText).toContain('How the strategy is advanced');
    expect(component.policyBrief?.strategy?.components.length).toBe(6);
  });

  it('keeps existing non-policy report requests on their original response path', async () => {
    component.selectReportType(component.reportTypes.find((r) => r.id === 'executive-summary')!);
    await component.generateReport();
    expect(set.calls.mostRecent().args[0].policyBriefRequest).toBeUndefined();
    updates.next({ status: { state: 'COMPLETED' }, response: 'A clear executive summary.' });
    expect(component.reportText).toBe('A clear executive summary.');
    expect(component.policyBrief).toBeNull();
  });

  it('offers every format once and remembers the instructions for each one', async () => {
    const ids = component.reportCollections.flatMap(group => group.formats.map(format => format.id));
    expect(ids.sort()).toEqual(component.reportTypes.map(format => format.id).sort());
    const first = component.getSelectedReportType()!;
    component.reportFocus = 'Explain maintenance costs.';
    component.selectReportType(component.reportTypes.find(type => type.id === 'business-plan')!);
    expect(component.reportFocus).toBe('');
    component.selectReportType(first);
    await component.generateReport();
    expect(set.calls.mostRecent().args[0].prompt).toContain('Explain maintenance costs.');
  });

  it('keeps a successful report when the next request fails, and never interrupts another tool', async () => {
    await component.generateReport();
    await component.generateReport();
    expect(set).toHaveBeenCalledTimes(1);
    component.studioActivePanel = 'infographic';
    updates.next({ status: { state: 'COMPLETED' }, response: 'Our strategy:\nPower for clinics.\nNext steps:\nTrain technicians.' });
    expect(component.studioActivePanel).toBe('infographic');
    expect(component.editingReport).toBeFalse();
    expect(component.reportSections).toEqual(['Our strategy', 'Next steps']);
    const previous = component.reportFormatted;
    component.selectReportType(component.reportTypes.find(type => type.id === 'business-plan')!);
    await component.generateReport();
    updates.next({ status: { state: 'ERRORED', message: 'Try again' } });
    expect(component.reportError).toBe('Try again');
    expect(component.reportLoading).toBeFalse();
    expect(component.reportFormatted).toBe(previous);
    expect(component.getReportTypeForExport()?.id).toBe('executive-summary');
    await component.generateReport();
    updates.next({ status: { state: 'COMPLETED' }, response: '   ' });
    expect(component.reportError).toBeTruthy();
    expect(component.reportFormatted).toBe(previous);
  });

  it('pins feedback to the reviewer and keeps it if the next review fails', async () => {
    const original = component.selectedAiEvaluator;
    await component.requestAiFeedback();
    component.selectedAiEvaluator = component.aiEvaluatorOptions[1];
    updates.next({ status: { state: 'COMPLETED' }, response: '**Scores:**\nImpact: 8/10 (Clear)\nImprovements:\n1. Add costs.' });
    expect(component.feedbackEvaluator).toBe(original);
    expect(component.aiFeedbackParsed.scores[0].scoreValue).toBe('8');
    expect(component.aiFeedbackParsed.improvements).toEqual(['Add costs.']);
    await component.requestAiFeedback();
    updates.error(new Error('Disconnected'));
    expect(component.aiFeedbackLoading).toBeFalse();
    expect(component.aiFeedbackError).toBeTruthy();
    expect(component.feedbackEvaluator).toBe(original);
    expect(component.aiFeedbackFormatted).toContain('Add costs.');
  });

  it('sends visual direction separately and preserves it after an unsuccessful request', async () => {
    component.visualDirection = '  Use blue watercolor.\nEmphasize the clinic.  ';
    await component.generateInfographic();
    expect(set.calls.mostRecent().args[0]).toEqual({
      solutionId: 'solution', solutionTitle: 'Clinic power', prompt: component.currentDraftText,
      visualDirection: 'Use blue watercolor.\nEmphasize the clinic.',
    });
    updates.next({ status: { state: 'ERRORED', message: 'Please retry.' } });
    expect(component.visualDirection).toContain('blue watercolor');
    component.visualDirection = '   ';
    await component.generateInfographic();
    expect(set.calls.mostRecent().args[0].visualDirection).toBeUndefined();
    expect(set.calls.count()).toBe(2);
  });

  it('supports a PowerPoint-only deck and keeps earlier artwork after an empty reply', async () => {
    await component.generateAiPresentation();
    updates.next({ status: { state: 'COMPLETED' }, response: { slideCount: 6, downloadUrl: 'https://example.org/demo.pptx' } });
    expect(component.presentationCount).toBe(6);
    expect(component.presentationPptxUrl).toContain('demo.pptx');
    expect(component.presentationPresentUrl).toBe('');
    component.infographicImageUrl = 'https://example.org/previous.png';
    await component.generateInfographic();
    updates.next({ status: { state: 'COMPLETED' } });
    expect(component.infographicLoading).toBeFalse();
    expect(component.infographicError).toBeTruthy();
    expect(component.infographicImageUrl).toContain('previous.png');
  });
});
