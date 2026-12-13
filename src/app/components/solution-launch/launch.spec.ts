import { firstValueFrom, of } from 'rxjs';
import { SlpLaunchResourceService } from '../../services/slp-launch-resource.service';
import { SlpReachService } from '../../services/slp-reach.service';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { csv, deadlinePassed, emailAddress, freshEntry, isDue, publicLink, startLetter, uniqueLeads, webUrl } from './launch';
import { guides } from './launch-guides';
import { LaunchNotebook } from './launch-notebook';
import { LaunchSearchService, SearchScope } from './launch-search.service';

describe('Solution Launch', () => {
  const project = {title: 'Socratic Lens', solutionArea: 'AI and Education', communityVisibility: 'private' as const};
  const guide = guides('publish', project)[0];

  it('matches topic and SDG without interpreting incidental letters as AI', () => {
    expect(guide.name).toBe('Edutopia');
    expect(guides('fund', project).map(x => x.name)).toContain('Spencer Foundation');
    const food = guides('publish', {title: 'A campaign for clean rainwater'});
    expect(food.map(x => x.name)).not.toContain('ICTworks');
    expect(guides('partner', {sdgs: ['SDG4 Quality Education']})[0].name).toBe('Digital Promise');
    expect(guides('fund', {solutionArea: 'Medical research'})[0].name).toBe('Grand Challenges');
  });

  it('keeps private and unconfirmed links out of outreach', () => {
    expect(publicLink({...project, feedEligible:true, isPrivate:false}, 'demo')).toBe('');
    expect(publicLink({feedEligible:false, isPrivate:false}, 'demo')).toBe('');
    expect(publicLink({feedEligible:true, isPrivate:false, feedStatus:'submitted'}, 'demo')).toContain('/share/solution-view/demo');
    expect(publicLink({feedEligible:true, isPrivate:false, feedStatus:'in-development'}, 'demo')).toContain('/share/solution-preview/demo');
    const letter = startLetter(project.title, 'Learners ask questions.', {firstName:'Kim'}, guide);
    expect(letter.subject).toContain('Edutopia');
    expect(letter.body).toContain('Learners ask questions.');
    expect(letter.body).not.toContain('https://');
  });

  it('normalizes tracking links and rejects non-web links and mail headers', () => {
    expect(webUrl('javascript:alert(1)')).toBe('');
    expect(webUrl('https://somebody@example.org')).toBe('');
    expect(webUrl('https://example.org/?utm_medium=web&ref=one&fbclid=x')).toBe('https://example.org/?ref=one');
    expect(emailAddress('bad@example.org?bcc=other@example.org')).toBe('');
    expect(uniqueLeads([guide, {...guide, id:'alias',url:guide.url+'?utm_campaign=a'}])).toEqual([guide]);
  });

  it('marks unambiguous expired dates only and respects closed follow-ups', () => {
    expect(deadlinePassed('2026-12-12','2026-12-13')).toBeTrue();
    expect(deadlinePassed('December 12, 2026','2026-12-13')).toBeTrue();
    expect(deadlinePassed('2026-12-13','2026-12-13')).toBeFalse();
    expect(deadlinePassed('Rolling')).toBeFalse();
    expect(deadlinePassed('01/09/26')).toBeFalse();
    const entry = {...freshEntry(guide), followUp: '2026-12-13'};
    expect(isDue(entry,'2026-12-13')).toBeTrue();
    expect(isDue({...entry,stage:'Closed'},'2026-12-13')).toBeFalse();
  });

  it('quotes multiline CSV notes and neutralizes spreadsheet formulas', () => {
    const text = csv([{...freshEntry(guide), notes:'=test("a")\nnext'}]);
    expect(text).toContain('"\u0027=test(""a"")\nnext"');
  });

  it('keeps notes per account and solution, restoring entries across tabs and reloads', () => {
    const book = new LaunchNotebook();
    const uid = crypto.randomUUID();
    const entry = {...freshEntry(guide), notes:'Remember this', draft:{subject:'Test',body:'Hello'}};
    try {
      book.open(uid,'demo');
      expect(book.save(entry)).toBeTrue();
      book.save({...entry, stage:'Contacted'});
      book.open(uid,'elsewhere');
      expect(book.data.entries).toEqual([]);
      book.open('different','demo');
      expect(book.data.entries).toEqual([]);
      book.open(uid,'demo');
      expect(book.data.entries.length).toBe(1);
      expect(book.find(guide)?.stage).toBe('Contacted');
      expect(book.find(guide)?.draft).toEqual(entry.draft);
      book.remove(entry);
      expect(book.find(guide)).toBeUndefined();
    } finally { localStorage.removeItem('gsl:launch:1:' + uid + ':demo'); }
  });

  it('does not pretend a write succeeded if browser storage is full', () => {
    const book = new LaunchNotebook();
    book.open('local-user', 'local-solution');
    spyOn(Storage.prototype, 'setItem').and.throwError('quota');
    expect(book.save(freshEntry(guide))).toBeFalse();
    expect(book.error).toContain('Couldn’t save');
    expect(book.data.entries).toEqual([]);
  });

  it('shares concurrent lookups, scopes the cache and excludes previously loaded sources', async () => {
    const scope: SearchScope = {solutionId:'demo', uid:crypto.randomUUID(), lane:'fund', location:{mode:'global'}};
    const invoke = jasmine.createSpy('callable').and.callFake(({append}: {append: boolean}) => {
      const id = append ? 'second' : 'first';
      return of({generatedAt:new Date().toISOString(),resources:[{id, name:'Resource', type:'Grant',url:'https://example.org/'+id,
        whyRelevant:'Description',specificFit:'Project connection',nextAction:'Read'}]});
    });
    const fns = {httpsCallable: () => invoke} as unknown as AngularFireFunctions;
    const resources = new SlpLaunchResourceService(fns);
    const service = new LaunchSearchService(resources, new SlpReachService(fns));
    try {
      const none = service.read(scope);
      expect(invoke).not.toHaveBeenCalled();
      const first = service.search(scope,'find',none);
      expect(service.search(scope,'find',none)).toBe(first);
      const page = await firstValueFrom(first);
      expect(service.pending(scope)).toBeUndefined();
      expect(service.read(scope).leads[0].id).toBe('first');
      expect(service.read({...scope, uid:'nobody'}).leads).toEqual([]);
      expect(service.read({...scope, location:{mode:'location',city:'Lima',country:'Peru'}}).leads).toEqual([]);
      const more = await firstValueFrom(service.search(scope,'more',page));
      expect(invoke.calls.mostRecent().args[0].excludedIds).toEqual(['first']);
      expect(more.leads.map(x=>x.id)).toEqual(['first','second']);
      const unchanged = await firstValueFrom(service.search(scope,'more',more));
      expect(unchanged.leads).toEqual(more.leads);
      expect(unchanged.message).toContain('No new matches');
    } finally { resources.clearCachedSearch({solutionId:'demo:'+scope.uid,lane:'fund',location:scope.location}); }
  });
});
