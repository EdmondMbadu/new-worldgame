import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';

// The public HTML never contains an editor link. Recheck on sign-in, sign-out
// and Back so the previous account's controls cannot survive a session change.
export async function watchAccess(reportId) {
  const tools = document.querySelector('.edition-tools');
  if (!tools) return;
  const config = __LIBRARY_AUTH__ || await fetch('/__/firebase/init.json').then(r => r.json());
  const app = initializeApp(config);
  const auth = getAuth(app);
  const check = httpsCallable(getFunctions(app), 'managePublication');
  const link = document.createElement('a');
  link.textContent = 'Manage publication';
  link.href = '/publication/a' + reportId + '?edit=1';
  const separator = document.createTextNode(' · ');
  let generation = 0;
  function clear() {
    generation++;
    link.remove();
    separator.remove();
  }
  async function refresh(user) {
    clear();
    if (!user) return;
    const pending = generation;
    try {
      const { data } = await check({action:'access'});
      if (pending === generation && data?.allowed === true && auth.currentUser?.uid === user.uid) {
        tools.append(separator, link);
      }
    } catch { /* A failed permission check leaves only the public controls. */ }
  }
  onAuthStateChanged(auth, refresh);
  addEventListener('pagehide', clear);
  addEventListener('pageshow', event => { if (event.persisted) refresh(auth.currentUser); });
}
