import { fakeAsync, tick } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { User } from '../models/user';
import { UserDirectorySearch } from './user-directory-search';

describe('User directory autocomplete', () => {
  const alex = { email: 'alex@example.test', firstName: 'Alex', lastName: 'Green' };
  const alexa = { email: 'alexa@example.test', firstName: 'Alexa', lastName: 'Grant' };
  let search: UserDirectorySearch;
  let read: jasmine.Spy;

  beforeEach(() => {
    read = jasmine.createSpy().and.returnValue(of([]));
    search = new UserDirectorySearch(read);
  });

  it('does no reads while typing quickly and searches only email for a pasted address', fakeAsync(() => {
    const pending = search.search('al', 8).subscribe();
    tick(120);
    pending.unsubscribe();
    read.and.returnValue(of([alex]));
    let matches: User[] = [];
    search.search(' Alex@example.test ', 8).subscribe((users) => (matches = users));
    expect(matches).toEqual([alex]);
    expect(read).toHaveBeenCalledOnceWith('emailLower', alex.email, 12);
    tick(300);
    expect(read).toHaveBeenCalledTimes(1);
  }));

  it('uses the surname for a full name and emits the first hit while other indexes are pending', fakeAsync(() => {
    const first = new Subject<User[]>();
    const last = new Subject<User[]>();
    read.and.callFake((field: string) =>
      field === 'firstNameLower' ? first : field === 'lastNameLower' ? last : of([]),
    );
    const events: User[][] = [];
    search.search(' Alex   Gr ', 8).subscribe((users) => events.push(users));
    tick(130);
    expect(read).toHaveBeenCalledWith('firstNameLower', 'alex', 12);
    expect(read).toHaveBeenCalledWith('lastNameLower', 'gr', 12);
    expect(read).toHaveBeenCalledTimes(2);
    expect(events).toEqual([]);
    last.next([alex]);
    expect(events).toEqual([[alex]]);
    first.next([alex, alexa]);
    expect(events).toEqual([[alex]]);
    expect(last.observed || first.observed).toBeFalse();
  }));

  it('reuses complete prefixes in other pickers, including empty pages, until expiration', fakeAsync(() => {
    read.and.callFake((field: string) => of(field === 'firstNameLower' ? [alex, alexa] : []));
    search.search('al', 8).subscribe();
    tick(130);
    read.calls.reset();
    let matches: User[] = [];
    search.search('alexa', 15).subscribe((users) => (matches = users));
    expect(matches).toEqual([alexa]);
    tick(200);
    expect(read).not.toHaveBeenCalled();
    tick(60000);
    search.search('alexa', 12).subscribe();
    tick(130);
    expect(read).toHaveBeenCalledWith('firstNameLower', 'alexa', 12);
  }));

  it('refines truncated pages, merges legacy records, and removes duplicate emails', fakeAsync(() => {
    const page = Array.from({ length: 12 }, (_, i) => ({
      email: 'a' + i + '@example.test',
      firstName: 'Alan',
    }));
    read.and.callFake((field: string, prefix: string) => {
      if (field === 'firstNameLower') return of(prefix === 'al' ? page : [alex]);
      if (field === 'firstName') return of([{ ...alex, email: alex.email.toUpperCase() }, alexa]);
      return of([]);
    });
    search.search('al', 8).subscribe();
    tick(130);
    let matches: User[] = [];
    search.search('alex', 8).subscribe((users) => (matches = users));
    tick(130);
    expect(read).toHaveBeenCalledWith('firstNameLower', 'alex', 12);
    expect(matches.map((u) => u.firstName)).toEqual(['Alex', 'Alexa']);
  }));

  it('shares inflight reads, clears on account changes and never delivers the prior session', fakeAsync(() => {
    const stream = new Subject<User[]>();
    read.and.returnValue(stream);
    const next = jasmine.createSpy();
    search.search(alex.email, 8).subscribe(next);
    search.search(alex.email, 12).subscribe(next);
    expect(read).toHaveBeenCalledTimes(1);
    stream.next([alex]);
    expect(next).toHaveBeenCalledTimes(2);
    search.search('alex', 8).subscribe();
    search.clear();
    tick(200);
    expect(read).toHaveBeenCalledTimes(1);
    const late = new Subject<User[]>();
    read.and.returnValue(late);
    search.search(alex.email, 8).subscribe(next);
    expect(read).toHaveBeenCalledTimes(2);
    search.clear();
    expect(late.observed).toBeFalse();
    late.next([alex]);
    expect(next).toHaveBeenCalledTimes(2);
  }));

  it('keeps legacy results if one lookup fails and retries failed lookups', fakeAsync(() => {
    read.and.callFake((field: string) =>
      field === 'emailLower' ? throwError(() => new Error('offline')) : of([alex]),
    );
    let matches: User[] = [];
    search.search(alex.email, 8).subscribe((users) => (matches = users));
    expect(matches).toEqual([alex]);
    read.calls.reset();
    search.search(alex.email, 8).subscribe();
    expect(read).toHaveBeenCalledOnceWith('emailLower', alex.email, 12);
  }));
});
