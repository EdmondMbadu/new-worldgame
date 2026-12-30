import { applyRevision, publicationUpdates } from '../../src/app/utils/publication.ts';
import './share.js';
// A solution page: reading progress, contents, notes, citation, sharing and the
// hand-over to the solution builder. The text itself needs none of this.
import { themeToggle } from './theme.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

themeToggle($('#theme'));

// ---------------------------------------------------------------- progress + contents
const text = $('#text');
const bar = $('#progress');
const tocLinks = $$('#toc a, #toc-sheet a');
const targets = [...new Set(tocLinks.map((a) => a.getAttribute('href')))].map((h) => document.getElementById(h.slice(1))).filter(Boolean);
let ticking = false;
function onScroll() {
  ticking = false;
  const r = text.getBoundingClientRect();
  const span = r.height - innerHeight * 0.6;
  const p = Math.min(1, Math.max(0, -r.top / (span || 1)));
  bar.style.transform = `scaleX(${p})`;
  let current = null;
  for (const t of targets) if (t.getBoundingClientRect().top < innerHeight * 0.3) current = t.id;
  for (const a of tocLinks) {
    const on = a.getAttribute('href') === `#${current}`;
    a.classList.toggle('is-on', on);
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
  document.body.classList.toggle('past-head', scrollY > 320);
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);
onScroll();

// Contents sheet on small screens
const fab = $('#toc-fab');
const sheet = $('#toc-sheet');
function sheetOpen(open) {
  sheet.hidden = !open;
  fab.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('sheet-open', open);
  if (open) (sheet.querySelector('a.is-on') || sheet.querySelector('a'))?.focus({ preventScroll: true });
}
fab.addEventListener('click', () => sheetOpen(sheet.hidden));
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('a')) sheetOpen(false); });

// ---------------------------------------------------------------- notes
const pop = $('#pop');
const popText = $('#pop-text');
let popFor = null;
function closePop() {
  pop.hidden = true;
  popFor?.setAttribute('aria-expanded', 'false');
  popFor = null;
}
function openPop(a) {
  const note = document.getElementById(`note-${a.dataset.n}`);
  if (!note) return;
  if (popFor === a) return closePop();
  popFor?.setAttribute('aria-expanded', 'false');
  popFor = a;
  a.setAttribute('aria-expanded', 'true');
  popText.innerHTML = `<b>${a.dataset.n}</b> ${note.querySelector('span').innerHTML}`;
  pop.hidden = false;
  const r = a.getBoundingClientRect();
  const w = pop.offsetWidth;
  const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 12);
  const below = r.bottom + 10 + pop.offsetHeight < innerHeight;
  pop.style.left = `${left + scrollX}px`;
  pop.style.top = `${(below ? r.bottom + 10 : r.top - pop.offsetHeight - 10) + scrollY}px`;
  pop.classList.toggle('above', !below);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('sup.fn a');
  if (a) { e.preventDefault(); openPop(a); return; }
  if (!e.target.closest('#pop')) closePop();
});
for (const a of $$('sup.fn a')) a.setAttribute('aria-expanded', 'false');
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!pop.hidden) { const f = popFor; closePop(); f?.focus(); }
  if (!sheet.hidden) { sheetOpen(false); fab.focus(); }
});
addEventListener('resize', closePop);

// ---------------------------------------------------------------- authors
$('#more-authors')?.addEventListener('click', (e) => {
  const by = $('#byline');
  by.classList.toggle('open');
  e.currentTarget.textContent = by.classList.contains('open') ? 'Show fewer' : `Show all ${$$('.au', by).length}`;
});

// ---------------------------------------------------------------- citation + sharing
const toast = $('#toast');
let toastTimer = 0;
function say(msg) {
  toast.textContent = msg;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 2400);
}
async function copy(value) {
  try { await navigator.clipboard.writeText(value); return true; } catch {
    const t = document.createElement('textarea');
    t.value = value;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}
$('#cite-btn').addEventListener('click', async (e) => {
  say((await copy(e.currentTarget.dataset.cite)) ? 'Citation copied.' : 'Couldn’t copy. Select the text instead.');
});
// ---------------------------------------------------------------- build on this solution
// Same hand-over as /everyone: the solution builder reads this once, opens it as a new
// draft, and keeps any draft in progress safe.
$('#build-btn').addEventListener('click', (e) => {
  let brief;
  try { brief = JSON.parse($('#brief').textContent); } catch { return; }
  const payload = JSON.stringify({ version: 1, at: Date.now(), from: 'library', title: brief.title, answers: brief.answers });
  let stored = false;
  for (const store of [() => localStorage, () => sessionStorage]) {
    if (stored) break;
    try { store().setItem('gsl.everyone.handoff.v1', payload); stored = true; } catch { /* private mode */ }
  }
  if (!stored) return; // the builder opens empty, which is still useful
  e.preventDefault();
  location.href = `/start-a-solution?from=library&solution=${encodeURIComponent(location.pathname.split('/').filter(Boolean).pop())}`;
});

// Smooth in-page jumps that respect reduced motion; keep the address bar in step.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.closest('sup.fn')) return;
  const el = document.getElementById(a.getAttribute('href').slice(1));
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', a.getAttribute('href'));
  if (el.matches('li[id^="note-"]')) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
});

const reportId=document.querySelector('article.doc').dataset.id;
publicationUpdates().then(result=>applyRevision(document,result.editions['a'+reportId])).catch(()=>{ /* The print edition is always available. */ });

// A sign-in hint only loads the optional module. The server decides access.
try {
  if (localStorage.getItem('gsl.member') === '1') {
    import('./publication-access.js').then(m => m.watchAccess(reportId)).catch(() => {});
  }
} catch { /* The public reader also works without browser storage. */ }
