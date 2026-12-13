import { Injectable } from '@angular/core';
import { Observable, catchError, distinctUntilChanged, from, of, switchMap } from 'rxjs';
import { environment } from 'environments/environments';

export interface WritingLocation {
  step: number;
  question: number;
}
export interface WorkspaceVisitor {
  uid: string;
  writing?: WritingLocation;
}

type DatabaseApi = typeof import('firebase/database');
type Session = WritingLocation & { at: number };
type Sessions = Record<string, Record<string, Session>>;

// Each visible tab owns a separate connection. An idle tab cannot cancel another
// tab's typing, and a disconnected client cannot leave a permanent writing badge.
export function currentVisitors(sessions: Sessions, peers: Set<string>, now: number): WorkspaceVisitor[] {
  const visitors: WorkspaceVisitor[] = [];
  for (const uid of peers) {
    const tabs = Object.values(sessions[uid] || {});
    if (!tabs.length) continue;
    const writing = tabs
      .filter(
        (t) =>
          t.at > now - 6000 &&
          t.at <= now + 5000 &&
          Number.isInteger(t.step) &&
          t.step > 0 &&
          Number.isInteger(t.question) &&
          t.question > 0,
      )
      .sort((a, b) => b.at - a.at)[0];
    visitors.push({ uid, writing: writing && { step: writing.step, question: writing.question } });
  }
  return visitors;
}

@Injectable({ providedIn: 'root' })
export class WorkspacePresenceService {
  watch(
    solutionId: string,
    uid: string,
    members: string[],
    writing: Observable<WritingLocation | null>,
  ): Observable<WorkspaceVisitor[] | null> {
    const safeKey = (key: string) => !!key && !/[.#$\/\[\]]/.test(key);
    const peers = new Set(members.filter(safeKey));
    if (!safeKey(solutionId) || !safeKey(uid) || !peers.delete(uid)) return of(null);
    return from(import('firebase/database')).pipe(
      switchMap((api) =>
        this.connect(
          api,
          api.getDatabase(undefined, environment.firebase.databaseURL),
          solutionId,
          uid,
          peers,
          writing,
        ),
      ),
      // A heartbeat for the same question should not rerender the whole document.
      distinctUntilChanged(
        (before, after) =>
          before === after ||
          (!!before &&
            !!after &&
            before.length === after.length &&
            before.every(
              (person, i) =>
                person.uid === after[i].uid &&
                person.writing?.step === after[i].writing?.step &&
                person.writing?.question === after[i].writing?.question,
            )),
      ),
      // Older installations support global online status but not private sessions.
      // Never fall back to broadcasting workspace activity in a public context.
      catchError(() => of(null)),
    );
  }

  private connect(
    api: DatabaseApi,
    db: ReturnType<DatabaseApi['getDatabase']>,
    solution: string,
    uid: string,
    peers: Set<string>,
    writing: Observable<WritingLocation | null>,
  ) {
    return new Observable<WorkspaceVisitor[] | null>((observer) => {
      const room = api.ref(db, 'workspacePresence/' + solution);
      const session = api.push(room).key!;
      // A single multi-path update, addressed only to the known team. No names,
      // emails, avatars or draft content are stored in the database.
      const paths = Array.from(peers, (id) => [id, uid, session].join('/'));
      const removals = Object.fromEntries(paths.map((path) => [path, null]));
      let connected = false;
      let authorized = false;
      let active = false;
      let visible = !document.hidden;
      let location: WritingLocation | null = null;
      let sessions: Sessions = {};
      let offset = 0;
      let expiry: ReturnType<typeof setTimeout> | undefined;
      const fail = (error: unknown) => observer.error(error);

      const emit = () => {
        clearTimeout(expiry);
        if (!connected || !authorized) return;
        const now = Date.now() + offset;
        const visitors = currentVisitors(sessions, peers, now);
        if (visible) visitors.unshift({ uid });
        observer.next(visitors);
        if (visitors.some((visitor) => visitor.writing)) expiry = setTimeout(emit, 1000);
      };

      const publish = () => {
        if (!active || !paths.length) return;
        const value = {
          at: api.serverTimestamp(),
          step: location?.step || 0,
          question: location?.question || 0,
        };
        const updates = visible ? Object.fromEntries(paths.map((path) => [path, value])) : removals;
        void api.update(room, updates).catch(fail);
      };

      let connection = 0;
      const start = async () => {
        if (!connected || !authorized || active || !paths.length) return;
        const token = ++connection;
        // Register cleanup before advertising the session, including on reconnect.
        await api.onDisconnect(room).update(removals);
        if (token !== connection || observer.closed) return;
        active = true;
        publish();
      };

      const disconnect = api.onValue(api.ref(db, '.info/connected'), (snap) => {
        connected = snap.val() === true;
        if (!connected) {
          ++connection;
          active = false;
          location = null;
          observer.next(null);
        } else {
          void start().catch(fail);
          emit();
        }
      });
      const clock = api.onValue(api.ref(db, '.info/serverTimeOffset'), (snap) => {
        offset = Number(snap.val()) || 0;
        emit();
      });
      const inbox = api.onValue(
        api.child(room, uid),
        (snap) => {
          sessions = snap.val() || {};
          if (!authorized) {
            authorized = true;
            void start().catch(fail);
          }
          emit();
        },
        fail,
      );
      const activity = writing.subscribe((next) => {
        location = visible ? next : null;
        if (visible) publish();
      });
      const visibility = () => {
        visible = !document.hidden;
        if (!visible) location = null;
        publish();
        emit();
      };
      document.addEventListener('visibilitychange', visibility);

      return () => {
        ++connection;
        document.removeEventListener('visibilitychange', visibility);
        clearTimeout(expiry);
        disconnect();
        clock();
        inbox();
        activity.unsubscribe();
        if (active && paths.length) {
          void api
            .update(room, removals)
            .then(() => Promise.all(paths.map((path) => api.onDisconnect(api.child(room, path)).cancel())))
            .catch(() => {
              /* The registered disconnect handler is still in place. */
            });
        }
      };
    });
  }
}
