import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  merge,
  of,
  shareReplay,
  switchMap,
  take,
  takeUntil,
  throwError,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { User } from '../models/user';

const legacyFields = { firstNameLower: 'firstName', lastNameLower: 'lastName', emailLower: 'email' } as const;
type IndexedField = keyof typeof legacyFields;
type DirectoryField = IndexedField | (typeof legacyFields)[IndexedField];
type Lookup = [DirectoryField, string];
type Page = { field: DirectoryField; prefix: string; users: User[]; expires: number };
const PAGE_SIZE = 12;
const CACHE_SIZE = 48;
const CACHE_MS = 60_000;

function fieldsFor(term: string): [IndexedField, string][] {
  if (term.includes('@')) return [['emailLower', term]];
  const words = term.split(' ');
  const fields: [IndexedField, string][] = [
    ['firstNameLower', words[0]],
    ['lastNameLower', words[words.length - 1]],
  ];
  if (words.length === 1) fields.push(['emailLower', term]);
  return fields;
}

export function directoryMatches(users: User[], term: string, limit: number): User[] {
  const ranked = new Map<string, { user: User; score: number }>();
  for (const user of users) {
    const email = user.email?.trim().toLowerCase() || '';
    if (!email || ranked.has(email)) continue;
    const first = user.firstName?.trim().toLowerCase() || '';
    const last = user.lastName?.trim().toLowerCase() || '';
    const name = (first + ' ' + last).trim().replace(/\s+/g, ' ');
    let score: number;
    if (email === term) score = 0;
    else if (name === term) score = 1;
    else if (first === term || last === term) score = 2;
    else if (name.startsWith(term) || last.startsWith(term)) score = 3;
    else if (email.startsWith(term)) score = 4;
    else if (name.includes(term) || email.includes(term)) score = 5;
    else continue;
    ranked.set(email, { user, score });
  }
  return [...ranked.values()]
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((hit) => hit.user);
}

/** Shared across the pickers for one signed-in session. Never persist directory results. */
export class UserDirectorySearch {
  private readonly pages = new Map<string, Page>();
  private readonly pending = new Map<string, Observable<User[]>>();
  private readonly reset = new Subject<void>();

  constructor(
    private readonly read: (field: DirectoryField, prefix: string, size: number) => Observable<User[]>,
  ) {}

  clear(): void {
    this.reset.next();
    this.pages.clear();
    this.pending.clear();
  }

  search(input: string, limit: number): Observable<User[]> {
    const term = input.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!term || limit < 1) return of([]);
    return defer(() => {
      const now = Date.now();
      for (const [key, page] of this.pages) {
        if (page.expires <= now) this.pages.delete(key);
      }

      let matches = directoryMatches(
        [...this.pages.values()].flatMap((page) => page.users),
        term,
        limit,
      );
      const initial = matches.length ? of(matches) : EMPTY;
      const primary = fieldsFor(term);
      let failure: unknown;
      const run = (fields: Lookup[]) =>
        merge(
          ...fields.map(([field, prefix]) =>
            defer(() => this.lookup(field, prefix)).pipe(
              catchError((error) => {
                failure = error;
                return EMPTY;
              }),
            ),
          ),
        ).pipe(
          map((users) => {
            // Keep ties stable while the remaining fields arrive.
            matches = directoryMatches([...matches, ...users], term, limit);
            return matches;
          }),
          filter((results) => results.length > 0),
        );

      // Cached matches render synchronously. Only pause the network while the user is typing.
      const wait = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(term) ? of(0) : timer(130);
      return concat(
        initial,
        wait.pipe(switchMap(() => run(primary))),
        defer(() => {
          // Older profiles may have only the original, mixed-case fields.
          if (matches.length >= limit || matches[0]?.email?.toLowerCase() === term) return EMPTY;
          return run(primary.map(([field, prefix]) => [legacyFields[field], prefix]));
        }),
        defer(() => (matches.length ? EMPTY : failure ? throwError(() => failure) : of([]))),
      ).pipe(
        distinctUntilChanged((a, b) => a.length === b.length && a.every((user, i) => user === b[i])),
        takeUntil(this.reset),
      );
    });
  }

  private lookup(field: DirectoryField, prefix: string): Observable<User[]> {
    const key = field + ':' + prefix;
    const cached = this.pages.get(key);
    if (cached) return of(cached.users);
    // A truncated page can hide a more specific match. Only reuse complete prefixes.
    for (const page of this.pages.values()) {
      if (page.field === field && prefix.startsWith(page.prefix) && page.users.length < PAGE_SIZE) {
        return of(page.users);
      }
    }
    const existing = this.pending.get(key);
    if (existing) return existing;
    const request = defer(() => this.read(field, prefix, PAGE_SIZE)).pipe(
      timeout(5000),
      take(1),
      tap((users) => {
        if (this.pages.size >= CACHE_SIZE) this.pages.delete(this.pages.keys().next().value!);
        this.pages.set(key, { field, prefix, users, expires: Date.now() + CACHE_MS });
      }),
      finalize(() => this.pending.delete(key)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    this.pending.set(key, request);
    return request;
  }
}
