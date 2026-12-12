import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProblemFeedbackComponent } from './problem-feedback.component';

describe('ProblemFeedbackComponent', () => {
  let component: ProblemFeedbackComponent;
  let fixture: ComponentFixture<ProblemFeedbackComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [ProblemFeedbackComponent],
      imports: [CommonModule, FormsModule, RouterModule, TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of(null) } },
        { provide: SolutionService, useValue: { getSolution: () => of(undefined) } },
        { provide: AngularFireFunctions, useValue: {} },
      ],
    });
    fixture = TestBed.createComponent(ProblemFeedbackComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('includes zero scores and rounds up each criterion before the overall score', () => {
    const zero = component.mapNumbersToEvaluation([0, 0, 0, 0, 0, 0]);
    const review = component.mapNumbersToEvaluation([9, 8, 10, 8, 10, 8]);
    const summary = component.calculateAverageEvaluation([review, zero, zero]);
    expect(summary.achievable).toBe('3');
    expect(summary.ecological).toBe('4');
    expect(summary.average).toBe('4');
  });
});
