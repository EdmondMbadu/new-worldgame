import { fakeAsync, tick } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { ChallengesService } from './challenges.service';

describe('Challenge space resolution', () => {
  const page = { id: 'id', data: { heading: 'Local solutions' }, loadedByCustomUrl: false };
  const read = jasmine.createSpy('read');
  const callable = jasmine.createSpy('callable');
  const lookup = jasmine.createSpy('lookup');
  const auth = { currentUser: { uid: 'member' } };
  let service: ChallengesService;

  beforeEach(() => {
    read.calls.reset();
    lookup.calls.reset();
    auth.currentUser.uid = 'member';
    callable.and.returnValue(lookup);
    lookup.and.returnValue(of(page));
    read.and.returnValue(of({ id: page.id, data: () => page.data }));
    service = new ChallengesService({doc: () => ({get: read})} as any,
      {httpsCallable: callable} as any, auth as any, {} as any, {} as any);
  });
  it('uses a fresh rules-checked document for a signed-in click', async () => {
    expect(await service.resolveChallengePage('id')).toEqual(page);
    expect(read).toHaveBeenCalledOnceWith({source:'server'});
    expect(lookup).not.toHaveBeenCalled();
  });
  it('keeps custom URL resolution when no document matches the address', async () => {
    read.and.returnValue(of({data: () => undefined}));
    await service.resolveChallengePage('my-class');
    expect(lookup).toHaveBeenCalledOnceWith({idOrSlug:'my-class'});
  });
  it('never displays a cached record on access failure', async () => {
    read.and.returnValue(throwError(() => new Error('not available')));
    lookup.and.returnValue(of(null));
    expect(await service.resolveChallengePage('private')).toBeNull();
  });
  it('does not use a direct read without a current account', async () => {
    auth.currentUser.uid = '';
    lookup.and.returnValue(of(null));
    expect(await service.resolveChallengePage('id')).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it('falls back on a stalled read and eventually exits if both requests stall', fakeAsync(() => {
    read.and.returnValue(NEVER);
    lookup.and.returnValue(NEVER);
    const failed = jasmine.createSpy('failed');
    service.resolveChallengePage('id').catch(failed);
    tick(3501);
    expect(lookup).toHaveBeenCalledTimes(1);
    tick(12001);
    expect(failed).toHaveBeenCalledTimes(1);
  }));
});
