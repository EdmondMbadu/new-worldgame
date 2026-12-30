import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { PublicationCatalog } from './publication-catalog';

describe('Progressive publication search', () => {
  it('shows immediate name hits but holds empty results until the last source settles', fakeAsync(() => {
    const row = {
      i:1, t:'Water', s:'water', names:['Jo Lee'], as:[], g:[], st:'', h:'', a:'', au:'Jo Lee', version:'a',
    };
    let release!: (value: Response) => void;
    const updates = new Promise<Response>(resolve => release = resolve);
    const respond = (value: unknown) => ({ok:true, json:async () => value}) as Response;
    spyOn(window, 'fetch').and.callFake(async url => {
      if (url === '/api/publications') return updates;
      return respond(url === '/solutions/catalog.json' ? {rows:[row],text:'/body'} : {});
    });

    const catalog = new PublicationCatalog();
    const empty: number[] = [], names: number[] = [], community: number[] = [];
    catalog.search('nothinghere').subscribe(h => empty.push(h.length));
    catalog.search('Jo Lee').subscribe(h => names.push(h.length));
    catalog.search('Garden').subscribe(h => community.push(h.length));
    flushMicrotasks();
    expect(names[0]).toBe(1);
    expect(empty).toEqual([]);
    expect(community).toEqual([]);
    release(respond({editions:{},community:[{...row,i:'2',s:'',t:'Garden'}]}));
    flushMicrotasks();
    expect(community).toEqual([1]);
    expect(empty).toEqual([0]);
  }));
});
