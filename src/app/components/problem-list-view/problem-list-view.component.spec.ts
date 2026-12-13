import { fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { ElementRef, NgZone } from '@angular/core';
import { Solution } from 'src/app/models/solution';

import { ProblemListViewComponent } from './problem-list-view.component';

describe('ProblemListViewComponent filters', () => {
  let component: ProblemListViewComponent;

  beforeEach(() => {
    const stub = {} as any;
    component = new ProblemListViewComponent(stub, stub, stub, stub, stub, stub, stub);
    component.solutions = [
      { solutionId: 'pending', title: 'Pending idea', finished: 'false' },
      { solutionId: 'submitted', title: 'Submitted idea', finished: 'true' },
      {
        solutionId: 'legacy-submitted',
        title: 'Legacy submitted idea',
        finished: true,
      } as unknown as Solution,
    ];
    component.filteredSolutions = [];
    component.searchTerm = '';
    component.solutionFilter = 'all';
  });

  it('shows every solution by default', () => {
    component.applySolutionFilters();

    expect(component.filteredSolutions.map((solution) => solution.solutionId)).toEqual([
      'pending',
      'submitted',
      'legacy-submitted',
    ]);
  });

  it('shows only pending solutions after selecting Pending', () => {
    component.setSolutionFilter('pending');

    expect(component.filteredSolutions.map((solution) => solution.solutionId)).toEqual([
      'pending',
    ]);
  });

  it('shows only submitted solutions after selecting Submitted', () => {
    component.setSolutionFilter('submitted');

    expect(component.filteredSolutions.map((solution) => solution.solutionId)).toEqual([
      'submitted',
      'legacy-submitted',
    ]);
  });
});

describe('Workspace rendering', () => {
  it('appends batches on approach and ignores stale observer callbacks', () => {
    const stub = {} as any;
    const component = new ProblemListViewComponent(stub, stub, stub, stub, stub, stub, new NgZone({}));
    const observer = jasmine.createSpyObj<IntersectionObserver>('observer', ['observe', 'disconnect']);
    let notify!: IntersectionObserverCallback;
    spyOn(window, 'IntersectionObserver').and.callFake(function(callback) {
      notify = callback;
      return observer;
    });
    component.solutions = Array.from({length: 43}, (_, i) => ({title: 'Report ' + i, solutionId: String(i)}));
    component.applySolutionFilters();
    const target = document.createElement('div');
    component.moreSolutions = new ElementRef(target);
    expect(observer.observe).toHaveBeenCalledWith(target);
    const visible = (isIntersecting: boolean) => notify([{isIntersecting} as IntersectionObserverEntry], observer);
    visible(false);
    expect(component.visibleSolutions.length).toBe(18);
    visible(true);
    expect(component.visibleSolutions.length).toBe(36);
    visible(false);
    visible(true);
    expect(component.visibleSolutions).toEqual(component.solutions);
    component.moreSolutions = undefined;
    component.onSearchTermChange('Report');
    visible(true);
    expect(component.visibleSolutions.length).toBe(18);
    component.moreSolutions = new ElementRef(target);
    component.ngOnDestroy();
    expect(observer.disconnect).toHaveBeenCalledTimes(2);
  });

  it('loads only the additional team profiles and presence connections when scrolling', fakeAsync(() => {
    const stub = {} as any;
    const lookup = jasmine.createSpy().and.callFake(async (emails: string[]) =>
      emails.map(email => ({ uid: email, email })));
    const watch = jasmine.createSpy().and.callFake((ids: string[]) => of(new Set(ids)));
    const solutions = Array.from({ length: 20 }, (_, i) => ({
      solutionId: String(i), title: 'Project ' + i, participants: { member: 'p' + i + '@example.test' },
    }));
    const component = new ProblemListViewComponent(
      { currentUser: {}, getUsersByEmailsOnce: lookup } as any,
      { getAuthenticatedUserAllSolutions: () => of(solutions) } as any,
      stub, stub, stub, { watchOnlineUids$: watch } as any, stub
    );
    component.loadSolutions();
    tick(180);
    expect(lookup.calls.first().args[0].length).toBe(18);
    expect(watch.calls.first().args[0].length).toBe(18);
    component.showMore();
    tick(180);
    const additional = ['p18@example.test', 'p19@example.test'];
    expect(lookup.calls.mostRecent().args[0]).toEqual(additional);
    expect(watch.calls.mostRecent().args[0]).toEqual(additional);
    expect(component.onlineMembers(solutions[0]).length).toBe(1);
    expect(component.onlineMembers(solutions[19]).length).toBe(1);
    component.ngOnDestroy();
  }));

  it('limits the first batch but includes all solutions in search', () => {
    const stub = {} as any;
    const component = new ProblemListViewComponent(stub, stub, stub, stub, stub, stub, stub);
    component.solutions = Array.from({length: 43}, (_,i) => ({title: 'Report ' + i, solutionId: String(i)}));
    component.applySolutionFilters();
    expect(component.visibleSolutions.length).toBe(18);
    component.showMore();
    expect(component.visibleSolutions.length).toBe(36);
    component.onSearchTermChange('Report 42');
    expect(component.visibleSolutions.map(item => item.solutionId)).toEqual(['42']);
  });
});
