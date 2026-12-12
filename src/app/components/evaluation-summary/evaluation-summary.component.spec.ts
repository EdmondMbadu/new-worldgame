import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { Solution } from '../../models/solution';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { EvaluationSummaryComponent } from './evaluation-summary.component';

describe('Evaluation summary', () => {
  let fixture: ComponentFixture<EvaluationSummaryComponent>;
  let root: HTMLElement;
  let model: Subject<Solution | undefined>;
  let lookup: jasmine.Spy;
  let load: jasmine.Spy;

  beforeEach(() => {
    lookup = jasmine.createSpy().and.returnValue(of(null));
    model = new Subject();
    load = jasmine.createSpy().and.returnValue(model);
    TestBed.configureTestingModule({
      declarations: [EvaluationSummaryComponent],
      imports: [CommonModule, RouterModule, TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'example' })) } },
        { provide: AuthService, useValue: { currentUser: {}, getAUser: lookup } },
        { provide: SolutionService, useValue: { getSolution: load } },
      ],
    });
    fixture = TestBed.createComponent(EvaluationSummaryComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
  });

  function render(solution: Solution) {
    model.next(solution);
    fixture.detectChanges();
  }

  it('keeps stored zero ratings and the rounded aggregate, without turning missing values into zero', () => {
    render({
      evaluationSummary: { average: '4', achievable: '0', economical: 'invalid' },
      evaluationDetails: [{ average: '9' }, { average: '0', comment: 'My suggestion' }, { average: '0' }],
    });
    expect(root.querySelector('.score-ring span')?.textContent).toContain('4.0');
    const criteria = root.querySelectorAll('.criterion strong');
    expect(criteria.length).toBe(6);
    expect(criteria[0].textContent).toContain('0.0');
    expect(criteria[3].textContent).toContain('—');
    expect(root.querySelector('article')?.textContent).toContain('My suggestion');
    expect(root.querySelector('.rating')?.textContent).toContain('0.0');
    expect(root.querySelectorAll('article').length).toBe(3);
  });

  it('matches older feedback by id even if profiles arrive in a different order', () => {
    const a = new Subject<User>(),
      b = new Subject<User>();
    lookup.and.callFake((uid: string) => (uid === 'a' ? a : b));
    const entries = [
      { evaluatorId: 'b', average: '8' },
      { evaluatorId: 'a', average: '9', comment: 'Proposal' },
    ];
    render({ evaluationDetails: entries });
    b.next({ firstName: 'Second' });
    a.next({ firstName: 'First' });
    fixture.detectChanges();
    expect(root.querySelector('article h3')?.textContent).toContain('First');
    expect(entries[0].evaluatorId).toBe('b');
    render({ evaluationDetails: entries });
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(root.querySelector('.overview')).toBeNull();
  });

  it('lets a team read earlier rounds without mixing them with the current version', () => {
    render({
      evaluationDetails: [],
      evaluationHistory: [
        { archivedAtMs: 1000, evaluationSummary: { average: '3' }, numberofTimesEvaluated: '2' },
        {
          archivedAtMs: 2000,
          evaluationSummary: { average: '8' },
          evaluationDetails: [{ comment: 'Recent note' }],
        },
      ],
    });
    expect(fixture.componentInstance.total).toBe(3);
    expect(root.querySelector('article')).toBeNull();
    root.querySelector<HTMLButtonElement>('.lab-empty button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('article')?.textContent).toContain('Recent note');
    const picker = root.querySelector('select')!;
    picker.value = '1';
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(root.querySelector('.score-ring span')?.textContent).toContain('3.0');
    expect(root.querySelector('article')).toBeNull();
  });

  it('keeps the preview off the initial render and links back to this report', () => {
    render({ finished: 'true', title: 'Test' });
    expect(root.querySelector('app-solution')).toBeNull();
    expect(root.querySelector('nav .lab-action')?.getAttribute('href')).toContain(
      '/solution-view/example?returnTo=%2Fevaluation-summary%2Fexample',
    );
    root.querySelector<HTMLButtonElement>('.cover')!.click();
    fixture.detectChanges();
    expect(root.querySelector('dialog')?.open).toBeTrue();
    expect(root.querySelector('app-solution')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('.preview-title button')!.click();
    expect(root.querySelector('dialog')?.open).toBeFalse();
  });

  it('recovers from a failed load and handles unavailable profile images', () => {
    model.error(new Error('offline'));
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')).toBeTruthy();
    lookup.and.returnValue(throwError(() => new Error('unavailable')));
    load.and.returnValue(
      of({ evaluationDetails: [{ evaluatorId: 'id', evaluatorName: 'Reviewer', average: '6' }] }),
    );
    root.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('h3')?.textContent).toContain('Reviewer');
    fixture.destroy();
    expect(model.observed).toBeFalse();
  });
});
