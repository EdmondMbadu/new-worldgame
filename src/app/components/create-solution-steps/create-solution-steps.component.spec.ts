import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { TranslateModule } from '@ngx-translate/core';
import { CreateSolutionStepsComponent } from './create-solution-steps.component';

describe('Challenge people', () => {
  let people: CreateSolutionStepsComponent;
  let fixture: ComponentFixture<CreateSolutionStepsComponent>;
  let search: jasmine.Spy, lookup: jasmine.Spy;
  const profile = { email: 'alex@example.test', firstName: 'Alex', lastName: 'Green' };
  beforeEach(() => {
    search = jasmine.createSpy().and.returnValue(of([profile]));
    lookup = jasmine.createSpy().and.resolveTo([]);
    TestBed.configureTestingModule({
      imports: [CreateSolutionStepsComponent, TranslateModule.forRoot()],
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: { email: 'owner@example.test', firstName: 'Robin' },
            searchUsers: search,
            getUsersByEmails: lookup,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CreateSolutionStepsComponent);
    people = fixture.componentInstance;
    people.owner = 'owner@example.test';
    people.lists = {
      team: { input: '', members: [], error: '' },
      reviewers: { input: '', members: [], error: '' },
    };
    fixture.detectChanges();
  });

  function type(input: HTMLInputElement, value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('searches by full name and selects with the keyboard, preserving the profile', fakeAsync(() => {
    tick();
    const input = fixture.nativeElement.querySelector('#team');
    type(input, 'Al');
    tick(120);
    type(input, 'Alex Green');
    tick(225);
    fixture.detectChanges();
    expect(search.calls.mostRecent().args).toEqual(['alex green', 8]);
    expect(fixture.nativeElement.querySelector('[role=option]').textContent).toContain('Alex Green');
    for (const key of ['ArrowDown', 'Enter']) input.dispatchEvent(new KeyboardEvent('keydown', { key }));
    tick();
    fixture.detectChanges();
    expect(people.lists.team.members[0]).toEqual(
      jasmine.objectContaining({ email: profile.email, label: 'Alex Green' }),
    );
    expect(fixture.nativeElement.querySelector('.address').textContent).toContain(profile.email);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(lookup).not.toHaveBeenCalled();
  }));

  it('keeps the highlighted invitation on the same person as results arrive', fakeAsync(() => {
    tick();
    const stream = new Subject<(typeof profile)[]>();
    search.and.returnValue(stream);
    const input = fixture.nativeElement.querySelector('#team');
    type(input, 'Alex');
    stream.next([profile]);
    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown'}));
    stream.next([{...profile, email: 'other@example.test'}, profile]);
    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    expect(people.lists.team.members[0].email).toBe(profile.email);
    expect(stream.observed).toBeFalse();
    tick();
  }));

  it('cancels stale searches, filters unavailable people and supports reviewer selection', fakeAsync(() => {
    tick();
    const stale = new Subject<(typeof profile)[]>();
    search.and.returnValues(
      stale,
      of([profile, profile, { email: people.owner }, { email: 'taken@example.test' }]),
    );
    people.lists.team.members.push({ email: 'taken@example.test' });
    type(fixture.nativeElement.querySelector('#team'), 'joe');
    tick(250);
    type(fixture.nativeElement.querySelector('#reviewers'), 'Alex@');
    tick(250);
    stale.next([{ ...profile, email: 'joe@example.test' }]);
    fixture.detectChanges();
    const matches = fixture.nativeElement.querySelectorAll('[role=option]');
    expect(matches.length).toBe(1);
    matches[0].click();
    tick();
    expect(people.lists.reviewers.members[0].email).toBe(profile.email);
    expect(people.lists.team.members.length).toBe(1);
  }));

  it('does not silently pick between multiple people with the same name', fakeAsync(() => {
    tick();
    search.and.returnValue(of([profile, { ...profile, email: 'other@example.test' }]));
    const input = fixture.nativeElement.querySelector('#team');
    type(input, 'Alex Green');
    tick(250);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(people.lists.team.members).toEqual([]);
    expect(people.highlighted).toBe(0);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(people.matches).toEqual([]);
  }));

  it('resolves pasted addresses in one batch while keeping outside emails', async () => {
    lookup.and.resolveTo([profile]);
    people.lists.team.input = 'Alex@example.test, guest@example.test';
    expect(people.commit()).toBeTrue();
    await Promise.resolve();
    expect(lookup).toHaveBeenCalledOnceWith(['alex@example.test', 'guest@example.test']);
    expect(people.lists.team.members[0].label).toBe('Alex Green');
    expect(people.lists.team.members[1].email).toBe('guest@example.test');
  });

  it('keeps email entry available when the directory fails', fakeAsync(() => {
    tick();
    search.and.returnValue(throwError(() => new Error('offline')));
    lookup.and.rejectWith(new Error('offline'));
    type(fixture.nativeElement.querySelector('#team'), profile.email);
    tick(250);
    expect(people.message).toBe('searchFailed');
    expect(people.commit()).toBeTrue();
    tick();
    expect(people.lists.team.members).toEqual([{ email: profile.email }]);
  }));

  it('keeps pasted addresses editable and avoids adding a partial invalid list', () => {
    const { team } = people.lists;
    team.input = 'a@example.test, invalid';
    expect(people.commit()).toBeFalse();
    expect(team.members).toEqual([]);
    expect(team.error).toBe('invalidEmail');
    team.input = 'A@example.test; b@example.test, a@example.test';
    expect(people.commit()).toBeTrue();
    expect(team.members).toEqual([{ email: 'a@example.test' }, { email: 'b@example.test' }]);
    people.edit('team', 0);
    expect(team.input).toBe('a@example.test');
    people.remove('team', 0);
    expect(team.members).toEqual([]);
  });

  it('prevents adding the owner or assigning two roles to an address', () => {
    const { team, reviewers } = people.lists;
    team.input = 'Owner@example.test';
    expect(people.commit()).toBeFalse();
    expect(team.error).toBe('duplicate');
    team.input = 'alex@example.test';
    reviewers.input = 'Alex@example.test';
    expect(people.commit()).toBeFalse();
    expect(reviewers.error).toBe('otherRole');
    people.remove('team', 0);
    expect(people.commit()).toBeTrue();
  });
});
