import { AngularFirestore } from '@angular/fire/compat/firestore';
import { fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { studioMetadata } from '../playground-steps/studio-metadata';
import { LaunchStudioService, launchSource, readMaterial } from './launch-studio.service';

describe('Studio material in Launch', () => {
  it('recognizes older work and excludes other solutions even when their titles match', () => {
    const legacy = {prompt:'Directions\nReport Type: Article (500 words)\nInstruction: ...', response:'An earlier article'};
    const item = readMaterial('prior', legacy, 'active');
    expect(item?.unassigned).toBeTrue();
    expect(item?.label).toBe('Article (500 words)');
    expect(item?.text).toBe('An earlier article');
    expect(readMaterial('other', {...legacy, solutionId:'elsewhere',solutionTitle:'Same'}, 'active')).toBeNull();
  });

  it('separates ready, pending and unsuccessful requests without exposing the prompt', () => {
    const base = {...studioMetadata('active','Title','Sam',false), prompt:'Do not display this', reportTypeId:'funding-sources'};
    expect(readMaterial('r',base,'active')?.state).toBe('pending');
    expect(readMaterial('r',{...base,status:{state:'ERRORED'}},'active')?.state).toBe('failed');
    const complete = readMaterial('r',{...base,response:'Completed funding list'},'active');
    expect(complete?.label).toBe('Funding report');
    expect(complete?.text).toBe('Completed funding list');
    expect(JSON.stringify(complete)).not.toContain('Do not display this');
  });

  it('limits the live query and reuses it during solution tab changes', fakeAsync(() => {
    const ref: any = {};
    for (const op of ['orderBy','startAt','endAt','limit']) ref[op] = jasmine.createSpy(op).and.returnValue(ref);
    const doc = {id:'report', data:()=>({solutionId:'active',response:'Saved'})};
    const db = {collection:jasmine.createSpy('collection').and.callFake((_path, query) => {
      query(ref);
      return {snapshotChanges:()=>of([{payload:{doc}}])};
    })};
    const studio = new LaunchStudioService(db as unknown as AngularFirestore);
    const recent = studio.recent('me','active');
    const sub = recent.subscribe(items => expect(items[0]?.text).toBe('Saved'));
    expect(studio.recent('me','active')).toBe(recent);
    expect(db.collection.calls.argsFor(0)[0]).toBe('users/me/report-requests');
    expect(ref.orderBy).toHaveBeenCalledWith('launchOrder','desc');
    expect(ref.startAt).toHaveBeenCalledWith('active:\uf8ff');
    expect(ref.endAt).toHaveBeenCalledWith('active:');
    expect(ref.limit).toHaveBeenCalledWith(12);
    expect(studio.recent('other','active')).not.toBe(recent);
    sub.unsubscribe();
    tick(1600);
  }));

  it('generates only when requested and uses the same funding format as Studio', async () => {
    const set = jasmine.createSpy('set').and.resolveTo();
    const doc = jasmine.createSpy('doc').and.returnValue({set,ref:{id:'test'}});
    const service = new LaunchStudioService({doc,createId:()=> 'test'} as unknown as AngularFirestore);
    const project = {title:'Learning',authorName:'name@example.org',strategyReview:'<b>A classroom pilot</b>'};
    expect(launchSource({title:'No draft'})).toBe('');
    expect(set).not.toHaveBeenCalled();
    await service.generate('me','demo',project,'funding-sources','Focus on schools.');
    expect(doc).toHaveBeenCalledWith('users/me/report-requests/test');
    const payload = set.calls.mostRecent().args[0];
    expect(payload.prompt).toContain('Report Type: Funding Sources List');
    expect(payload.prompt).toContain('Focus on schools.');
    expect(payload.prompt).toContain('A classroom pilot');
    expect(payload.byline).toBe('');
    expect(payload.solutionId).toBe('demo');
    expect(payload.launchOrder).toMatch(/^demo:/);
  });
});
