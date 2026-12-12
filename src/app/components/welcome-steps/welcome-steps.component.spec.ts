import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { WelcomeStepsComponent } from './welcome-steps.component';

describe('WelcomeStepsComponent', () => {
  it('selects, deselects and clears all 17 goals without changing the input array', () => {
    TestBed.configureTestingModule({ imports: [WelcomeStepsComponent, TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(WelcomeStepsComponent);
    const choices = fixture.componentInstance;
    choices.interests = true;
    const initial = [7];
    choices.goals = initial;
    choices.goalsChange.subscribe((value) => (choices.goals = value));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('input[type=checkbox]')).toHaveSize(17);
    choices.toggle(1);
    expect(choices.goals).toEqual([1, 7]);
    choices.toggle(7);
    expect(choices.goals).toEqual([1]);
    expect(initial).toEqual([7]);
    choices.toggleAll();
    expect(choices.goals).toHaveSize(17);
    choices.toggleAll();
    expect(choices.goals).toEqual([]);
  });
});
