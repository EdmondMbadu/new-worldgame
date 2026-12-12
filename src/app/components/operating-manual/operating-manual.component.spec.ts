import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { OperatingManualComponent } from './operating-manual.component';

describe('Operating manual', () => {
  let page: OperatingManualComponent;

  beforeEach(() => {
    const cards = new Proxy({}, {
      get: (_, id) => ({title: id === 'stateOfWorld' ? 'État du monde' : String(id), desc: ''}),
    });
    TestBed.configureTestingModule({
      providers: [
        {provide: AuthService, useValue: {user$: of(null)}},
        {provide: TranslateService, useValue: {stream: () => of({cards})}},
      ],
    });
    page = TestBed.runInInjectionContext(() => new OperatingManualComponent());
  });

  it('keeps all 17 destinations, the correct AI tour, and both local covers', () => {
    const guides = page.results();
    expect(new Set(guides.map(g => g.path)).size).toBe(17);
    expect(guides.find(g => g.id === 'stepsTour')?.path).toBe('/blogs/nwg-steps');
    for (const id of ['solutionLibraries', 'stateOfWorld']) {
      expect(guides.find(g => g.id === id)?.image).toMatch(/^\/assets\/img\//);
    }
  });

  it('filters translated titles by topic and resets both filters', () => {
    page.topic.set('research');
    page.query.set('  ETAT  ');
    expect(page.results().map(g => g.id)).toEqual(['stateOfWorld']);
    page.topic.set('design');
    expect(page.results()).toEqual([]);
    page.reset();
    expect(page.results().length).toBe(17);
  });

  it('uses a local fallback only once if an image fails', () => {
    const image = document.createElement('img');
    page.useFallback(image);
    expect(image.getAttribute('src')).toContain('/assets/img/');
    page.useFallback(image);
    expect(image.hidden).toBeTrue();
  });
});
