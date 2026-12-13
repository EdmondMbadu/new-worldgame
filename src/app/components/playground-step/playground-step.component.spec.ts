import { createStrategyReviewSyncMetadata } from '../../utils/strategy-review-sync';
import { SolutionService } from '../../services/solution.service';
import { AnswerHistory } from './answer-history';

describe('Answer history', () => {
  afterEach(() => sessionStorage.removeItem('gsl:drafts:' + JSON.stringify(['user', 'solution'])));
  it('separates users, questions and solutions and ignores inline image data', () => {
    const history = new AnswerHistory('user', 'solution');
    history.record('S1-A', 'one');
    history.record('S1-A', 'one');
    history.record('S1-B', 'two');
    history.record('S1-A', '<img src="data:image/png;base64,abc">');
    expect(new AnswerHistory('someone', 'solution').list('S1-A')).toEqual([]);
    expect(new AnswerHistory('user', 'other').list('S1-A')).toEqual([]);
    expect(new AnswerHistory('user', 'solution').list('S1-A').map((row) => row.html)).toEqual(['one']);
  });
  it('bounds the history even after many checkpoints', () => {
    const history = new AnswerHistory('user', 'solution');
    for (let i = 0; i < 60; i++) history.record('S1-A', String(i), true);
    expect(history.list('S1-A').length).toBe(24);
    expect(history.list('S1-A')[0].html).toBe('59');
  });
});

describe('Playground Firestore transaction', () => {
  function testService() {
    const service = Object.create(SolutionService.prototype) as SolutionService;
    const tx = {
      get: async () => ({
        exists: true,
        data: () => ({ status: { A: 'old', B: 'teammate' }, strategyReview: 'shared draft' }),
      }),
      set: jasmine.createSpy('set'),
    };
    Object.assign(service, {
      afs: { firestore: { doc: () => 'demo', runTransaction: (callback: any) => callback(tx) } },
      activity: { recordEvent: () => {} },
    });
    return { service, tx };
  }
  it('merges only changed, nonconflicting answers and returns the conflicting text', async () => {
    const { service, tx } = testService();
    const conflicts = await service.savePlaygroundChanges('demo', {
      A: { before: 'old', after: 'new' },
      B: { before: 'old', after: 'mine' },
    });
    expect(conflicts).toEqual({ B: 'teammate' });
    expect(tx.set.calls.first().args[1].status).toEqual({ A: 'new' });
    expect(tx.set.calls.first().args[2]).toEqual({ merge: true });
  });
  it('does not write a duplicate answer or overwrite a changed review', async () => {
    const { service, tx } = testService();
    await service.savePlaygroundChanges('demo', { A: { before: '', after: 'old' } });
    expect(
      await service.savePlaygroundChanges('demo', { S5: { before: 'old', after: 'mine' } }, true),
    ).toEqual({ S5: 'shared draft' });
    expect(tx.set).not.toHaveBeenCalled();
  });
});

describe('Shared draft decisions', () => {
  function setup() {
    const service = Object.create(SolutionService.prototype) as SolutionService;
    const status = {'S3-B': '<p>Plan</p>'};
    const metadata = createStrategyReviewSyncMetadata(status, 'kept-review');
    const current = {status, strategyReview: 'Draft', strategyReviewSyncMetadata: metadata};
    const tx = {get: async () => ({data: () => current}), update: jasmine.createSpy()};
    Object.assign(service, {
      serverTimestamp: () => 'now',
      afs: {doc: () => ({ref: 'solution'}), firestore: {runTransaction: (fn: Function) => fn(tx)}},
      activity: {recordEvent: jasmine.createSpy()},
    });
    return {service, metadata, tx, current};
  }

  it('rejects an outdated choice when a teammate already kept the same wording', async () => {
    const {service, metadata, tx} = setup();
    await expectAsync(service.saveStrategyReviewReconciliation('demo','Draft',metadata,{
      previousReview:'Draft', reason:'kept-review', expectedPendingSteps:['S3'],
    })).toBeRejectedWithError(/STRATEGY_REVIEW_CHANGED/);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('rejects a changed source and only updates the draft fields if the sources still match', async () => {
    const {service, metadata, tx, current} = setup();
    const before = current.status['S3-B'];
    current.status['S3-B'] = '<p>Changed after opening</p>';
    await expectAsync(service.saveStrategyReviewReconciliation('demo', 'Draft', metadata, {
      previousReview:'Draft', reason:'kept-review',
    })).toBeRejectedWithError(/STRATEGY_STEPS_CHANGED/);
    expect(tx.update).not.toHaveBeenCalled();
    current.status['S3-B'] = before;
    await service.saveStrategyReviewReconciliation('demo','Draft',metadata,{
      previousReview:'Draft', reason:'kept-review',
    });
    expect(tx.update).toHaveBeenCalledTimes(1);
    const payload = tx.update.calls.first().args[1];
    expect(payload.strategyReview).toBe('Draft');
    expect(payload.status).toBeUndefined();
    expect(payload.strategyReviewSyncMetadata.pendingConflictStepKeys).toEqual([]);
  });
});
