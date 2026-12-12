import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-welcome-steps',
  templateUrl: './welcome-steps.component.html',
  styleUrl: './welcome-steps.component.css',
  imports: [TranslateModule],
})
export class WelcomeStepsComponent {
  @Input() interests = false;
  @Input() focus = '';
  @Output() focusChange = new EventEmitter<string>();
  @Input() goals: number[] = [];
  @Output() goalsChange = new EventEmitter<number[]>();

  readonly choices = ['solutions', 'explore', 'collaboration', 'implementation', 'other'];
  readonly colors = [
    '#E5243B',
    '#DDA63A',
    '#4C9F38',
    '#C5192D',
    '#FF3A21',
    '#26BDE2',
    '#FCC30B',
    '#A21942',
    '#FD6925',
    '#DD1367',
    '#FD9D24',
    '#BF8B2E',
    '#3F7E44',
    '#0A97D9',
    '#56C02B',
    '#00689D',
    '#19486A',
  ];
  readonly numbers = this.colors.map((_, i) => i + 1);

  toggle(goal: number) {
    this.goalsChange.emit(
      this.goals.includes(goal)
        ? this.goals.filter((n) => n !== goal)
        : [...this.goals, goal].sort((a, b) => a - b),
    );
  }

  toggleAll() {
    this.goalsChange.emit(this.goals.length === this.numbers.length ? [] : [...this.numbers]);
  }
}
