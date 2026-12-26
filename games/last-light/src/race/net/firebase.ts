import { initializeApp } from 'firebase/app';
import { getDatabase, get, onChildAdded, onChildChanged, onDisconnect, onValue, ref, update } from 'firebase/database';
import { firebaseConfig } from '../../firebase-config';
import type { Store } from './store';

const within = <T,>(p: Promise<T>, ms = 10000) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);
let store: Store | null = null;
/** Race rooms in the project's Realtime Database. Its own app instance, so it never touches the signed-in session. */
export function liveStore(): Store {
  if (store) return store;
  const db = getDatabase(initializeApp({ ...firebaseConfig, databaseURL: 'https://new-worldgame-default-rtdb.firebaseio.com' }, 'race'));
  let offset = 0; onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  return (store = {
    now: () => Date.now() + offset,
    get: async (path) => (await within(get(ref(db, path)))).val(),
    update: (path, patch) => within(update(ref(db, path), patch)),
    on: (path, cb, fail) => onValue(ref(db, path), (s) => cb(s.val()), (e) => fail?.(e)),
    onChild: (path, cb) => { const at = ref(db, path), a = onChildAdded(at, (s) => cb(s.key!, s.val())), b = onChildChanged(at, (s) => cb(s.key!, s.val())); return () => { a(); b(); }; },
    onDrop: (path, patch) => { void onDisconnect(ref(db, path)).update(patch).catch(() => {}); },
    connected: (cb) => onValue(ref(db, '.info/connected'), (s) => cb(!!s.val())),
  });
}
