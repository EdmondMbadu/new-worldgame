import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from './auth.service';
import { isPlatformAdminUser } from '../utils/solution-ownership';

// Most readers need no network check. An admin profile is a hint to check
// the server's protected reviewer list. Clear access on every account change.
export function publicationAdmin() {
  const functions = inject(AngularFireFunctions);
  return toSignal(inject(AuthService).user$.pipe(
    map(user => isPlatformAdminUser(user) ? user?.uid : undefined),
    distinctUntilChanged(),
    switchMap(uid => uid
      ? functions.httpsCallable('managePublication')({action: 'access'}).pipe(
          map(result => result?.allowed === true),
          catchError(() => of(false)),
          startWith(false),
        )
      : of(false)),
    catchError(() => of(false)),
  ), {initialValue:false});
}
