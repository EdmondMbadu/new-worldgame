import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { Broadcast, Solution } from '../../models/solution';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { BroadcastedSolutionsComponent } from './broadcasted-solutions.component';

describe('Team invitations', () => {
  let fixture: ComponentFixture<BroadcastedSolutionsComponent>;
  let page: BroadcastedSolutionsComponent;
  let rows: BehaviorSubject<Partial<Broadcast>[]>;
  let projects: jasmine.Spy;
  const offers: Partial<Broadcast>[] = [
    { broadcastId: 'b', solutionId: 'b', status: 'active', title: 'Water quality', message: 'Old pitch' },
    { broadcastId: 'a', solutionId: 'a', status: 'paused', title: 'Composting' },
    { broadcastId: 'c', solutionId: 'c', status: 'pending' },
    { broadcastId: 'd', solutionId: 'd', status: 'stopped' },
  ];
  const solutions: Solution[] = [
    {
      solutionId: 'a',
      ownerName: 'Bea',
      description: '<p>Collect &amp; sort.</p>',
      participants: { a: 'A' },
    },
    {
      solutionId: 'b',
      authorName: 'Mo',
      broadCastInviteMessage: 'New pitch',
      recruitmentProfile: { skills: 'Mapping' },
      image: 'https://example.org/cover.jpg',
    },
  ];

  beforeEach(() => {
    rows = new BehaviorSubject(offers);
    projects = jasmine.createSpy().and.returnValue(of(solutions));
    TestBed.configureTestingModule({
      declarations: [BroadcastedSolutionsComponent],
      imports: [CommonModule, FormsModule, RouterModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of({ email: 'test@example.org' }) } },
        {
          provide: SolutionService,
          useValue: { listActiveBroadcasts: () => rows, getSolutionsByIds: projects },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(BroadcastedSolutionsComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('links only active and paused offers and prefers current team content', () => {
    expect(projects).toHaveBeenCalledOnceWith(['b', 'a']);
    expect(page.counts()).toEqual({ all: 2, active: 1, paused: 1 });
    const [water, compost] = page.cards();
    expect(water.message).toBe('New pitch');
    expect(water.image).toBe(solutions[1].image!);
    expect(compost.message).toBe('Collect & sort.');
    expect(compost.designers).toBe(1);
    expect(compost.image).not.toBe(water.fallback);
    expect(fixture.nativeElement.querySelector('article a').getAttribute('href')).toBe('/join/b');
  });

  it('searches skills and people, resets an empty filter and sorts locally', () => {
    page.query.set('  MAPPING  ');
    expect(page.cards().map((c) => c.id)).toEqual(['b']);
    page.status.set('paused');
    fixture.detectChanges();
    expect(page.cards()).toEqual([]);
    fixture.nativeElement.querySelector('.lab-empty button').click();
    expect(page.cards().length).toBe(2);
    page.query.set('bea');
    expect(page.cards()[0].id).toBe('a');
    page.reset();
    for (const order of ['title', 'oldest', 'newest'] as const) {
      page.sort.set(order);
      expect(page.cards()[0].id).toBe(order === 'newest' ? 'b' : 'a');
    }
    expect(projects).toHaveBeenCalledTimes(1);
  });

  it('releases live data when leaving and avoids lookups for an empty feed', () => {
    rows.next([]);
    expect(page.feed()).toEqual([]);
    expect(projects).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(rows.observed).toBeFalse();
  });

  it('offers a retry on errors without treating them as an empty feed', () => {
    projects.and.returnValue(throwError(() => new Error('offline')));
    rows.next(offers);
    expect(page.feed()).toBeNull();
    projects.and.returnValue(of(solutions));
    page.retry.next();
    expect(page.cards().length).toBe(2);
  });
});
