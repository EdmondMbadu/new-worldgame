import './share.js';
// The Project Drawdown guide: reading progress, contents, and a filter by verdict or by word.
// The guide is complete without this script; it only narrows what is shown.
import { themeToggle } from './theme.js';
import { fold } from './model.js';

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
  const p = Math.min(1, Math.max(0, -r.top / ((r.height - innerHeight * 0.6) || 1)));
  bar.style.transform = `scaleX(${p})`;
  let current = null;
  for (const t of targets) if (!t.hidden && t.getBoundingClientRect().top < innerHeight * 0.3) current = t.id;
  for (const a of tocLinks) {
    const on = a.getAttribute('href') === `#${current}`;
    a.classList.toggle('is-on', on);
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
  document.body.classList.toggle('past-head', scrollY > 320);
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);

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
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { sheetOpen(false); fab.focus(); } });

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const el = document.getElementById(a.getAttribute('href').slice(1));
  if (!el) return;
  e.preventDefault();
  if (el.hidden || el.closest('[hidden]')) reset();
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', `${location.search}${a.getAttribute('href')}`);
});

// ---------------------------------------------------------------- filter
// Entries carry space-separated tokens in data-v (a Drawdown verdict, or E4C's status);
// buttons with data-filter show one token at a time.
const entries = $$('.dd-s').map((el) => ({ el, v: el.dataset.v.split(' '), f: el.dataset.f }));
const segs = $$('[data-filter]');
const ui = { q: $('#dd-q'), clear: $('#dd-clear'), status: $('#dd-status'), form: $('#dd-find'), tools: $('#dd-tools') };
const LABEL = Object.fromEntries(segs.map((b) => [b.dataset.filter, b.dataset.label]));
const state = { v: '', q: '' };

function words(q) {
  return fold(q).split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t));
}
// A word matches the start of any word in the entry: "method" finds "methane", "ocean" finds "oceans".
const rx = (t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

function render() {
  if (!ui.tools) return;
  const ts = words(state.q).map(rx);
  let shown = 0;
  for (const e of entries) {
    const on = (!state.v || e.v.includes(state.v)) && ts.every((r) => r.test(e.f));
    e.el.hidden = !on;
    if (on) shown++;
  }
  for (const tier of $$('.dd-tier')) {
    const n = $$('.dd-s', tier).filter((x) => !x.hidden).length;
    tier.hidden = !n;
    const count = $('.dd-tier-n', tier);
    if (count) count.textContent = String(n);
  }
  const active = Boolean(state.v || ts.length);
  document.body.classList.toggle('is-narrowed', active);
  // While narrowed, chapters with nothing to show step aside.
  for (const ch of $$('.dd-ch')) ch.hidden = active && !$$('.dd-s', ch).some((x) => !x.hidden);
  $('#dd-none').hidden = !active || shown > 0;
  for (const b of segs) {
    const on = b.dataset.filter === state.v;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  $('.dd-spectrum', ui.tools)?.classList.toggle('has-on', Boolean(state.v));
  ui.clear.hidden = !state.q;
  ui.status.hidden = !active;
  if (active) {
    const what = [state.v && LABEL[state.v], ts.length && `matching “${state.q.trim()}”`].filter(Boolean).join(', ');
    ui.status.innerHTML = '';
    const b = document.createElement('b');
    const noun = ui.tools.dataset.noun || 'solution';
    const nouns = ui.tools.dataset.nouns || `${noun}s`;
    b.textContent = shown ? `${shown} ${shown === 1 ? noun : nouns}` : `No ${nouns}`;
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'dd-reset';
    all.textContent = 'Show all';
    ui.status.append(b, ` ${what}. `, all);
  }
  onScroll();
}

function writeUrl() {
  const p = new URLSearchParams();
  if (state.v) p.set('v', state.v);
  if (state.q.trim()) p.set('q', state.q.trim());
  // A narrowed view drops the #anchor, which may point at something no longer shown.
  const hash = state.v || state.q.trim() ? '' : location.hash;
  const url = `${location.pathname}${p.toString() ? `?${p}` : ''}${hash}`;
  if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
}
function reset() {
  state.v = '';
  state.q = '';
  ui.q.value = '';
  render();
  writeUrl();
}
function jumpToResults() {
  const first = entries.find((e) => !e.el.hidden)?.el;
  const tools = ui.tools;
  const target = first || tools;
  if (target.getBoundingClientRect().top > innerHeight * 0.75 || target.getBoundingClientRect().top < 0) {
    tools.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
}

// The hub page has no filter; only pages with tools wire them up.
if (ui.tools) {
  for (const b of segs) {
    b.addEventListener('click', () => {
      state.v = state.v === b.dataset.filter ? '' : b.dataset.filter;
      render();
      writeUrl();
      jumpToResults();
    });
  }
  let typing = 0;
  ui.q.addEventListener('input', () => {
    state.q = ui.q.value;
    render();
    clearTimeout(typing);
    typing = setTimeout(writeUrl, 300);
  });
  ui.form.addEventListener('submit', (e) => { e.preventDefault(); ui.q.blur(); writeUrl(); jumpToResults(); });
  ui.clear.addEventListener('click', () => { state.q = ''; ui.q.value = ''; render(); writeUrl(); ui.q.focus(); });
  ui.status.addEventListener('click', (e) => { if (e.target.closest('.dd-reset')) { reset(); ui.tools.scrollIntoView({ block: 'start' }); } });
  ui.q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (ui.q.value) ui.clear.click(); else ui.q.blur(); } });

  // Arriving with ?v= or ?q= (shared links), or at a solution's #anchor from a library search.
  {
    const p = new URLSearchParams(location.search);
    const v = p.get('v');
    if (v && segs.some((b) => b.dataset.filter === v)) state.v = v;
    state.q = p.get('q') || '';
    ui.q.value = state.q;
  }
  render();
  if (state.v || state.q) requestAnimationFrame(() => ui.tools.scrollIntoView({ block: 'start' }));
}
onScroll();
const landed = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
if (landed?.classList.contains('dd-s')) {
  landed.classList.add('flash');
  requestAnimationFrame(() => landed.scrollIntoView({ block: 'start' }));
}
