import { matchedAuthor, normalize, reportIndex, searchSections, updateReport, publicationPath } from '../../functions/src/shared/publications.ts';
import { publicationUpdates } from '../../src/app/utils/publication.ts';
import './share.js';
// The library page: search, area and SDG filters, kept in the URL.
// The page arrives complete; without this script every solution is still listed and linked.
import { themeToggle } from './theme.js';
import { BASE, SDGS, areaSlug, fold } from './model.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const html = document.documentElement;
const embedded = html.classList.contains('member-library');
const page = embedded ? parent : window;

// Native scrolling still works by touch and trackpad, including without script.
function setupGuideRail() {
  const rail = $('#guide-rail');
  const controls = $('.hg-controls');
  const [previous, next] = $$('button', controls);

  function update() {
    const end = rail.scrollWidth - rail.clientWidth;
    const focused = document.activeElement;
    controls.hidden = end <= 1;
    rail.classList.toggle('has-controls', !controls.hidden);
    previous.disabled = rail.scrollLeft <= 1;
    next.disabled = rail.scrollLeft >= end - 1;
    // Keep keyboard focus in the controls when the active arrow disappears.
    if (!controls.hidden && controls.contains(focused) && focused.disabled) {
      (previous.disabled ? next : previous).focus({ preventScroll: true });
    }
  }

  function advance(direction) {
    const [first, second] = rail.children;
    if (!second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    const index = direction > 0 ? Math.floor((rail.scrollLeft + 1) / step) + 1
      : Math.ceil((rail.scrollLeft - 1) / step) - 1;
    rail.scrollTo({ left: step * index, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  previous.addEventListener('click', () => advance(-1));
  next.addEventListener('click', () => advance(1));
  rail.addEventListener('scroll', update, { passive: true });
  rail.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const neighbor = event.key === 'ArrowRight' ? event.target.nextElementSibling
      : event.key === 'ArrowLeft' ? event.target.previousElementSibling : null;
    if (neighbor) {
      event.preventDefault();
      neighbor.focus();
      neighbor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
  if ('ResizeObserver' in window) new ResizeObserver(update).observe(rail);
  else addEventListener('resize', update);
  new MutationObserver(update).observe(rail, { childList: true });
  update();
}
setupGuideRail();

const idx = JSON.parse($('#idx').textContent);
const cards = new Map($$('#groups .card-shell').map((c) => [Number(c.dataset.id), c]));
const areaBySlug = new Map([...new Set(idx.map((d) => d.a))].map((a) => [areaSlug(a), a]));
const base = idx.slice();
let revisions = {};
let fullSource=null;
let communityPending = true;
let fullUnavailable = false;
function indexReport(d) {
  const overlay = revisions['a'+d.i];
  const changes = overlay?.version===d.version ? overlay?.changes : {};
  const sections = d.s ? searchSections(fullSource?.[d.i]||[],changes) : [['Overview',d.body||'']];
  d.search = reportIndex({...d,h:[d.h,...d.g.map(n=>SDGS[n]?.[0]||'')].join(' '),body:sections.flat().join(' ')});
  if(full) full[d.i]=sections.map(([h,t])=>({h,t,f:fold(t)}));
}
function communityCard(row){
  const shell=document.createElement('div');
  shell.className='card-shell';
  shell.innerHTML=' <a class="card community-card"><span class="card-top"><span class="area">Community publication</span></span><h3 class="card-title"></h3><span class="card-sum"></span><span class="card-foot"><span class="by"></span></span></a>';
  $('a',shell).href=publicationPath(row);
  if(embedded) $('a',shell).target='_top';
  return shell;
}
async function refresh(){
  let update;
  try{update=await publicationUpdates();}catch{update={editions:{},community:[]};}
  communityPending = false;
  revisions=update.editions;
  idx.splice(0,idx.length,...base.map(r=>updateReport(r,revisions['a'+r.i])),...update.community);
  $('#community-reports')?.remove();
  const group=document.createElement('section');
  group.id='community-reports'; group.className='group';
  group.innerHTML='<header class="group-h"><h2>Published by the community</h2></header><div class="grid"></div>';
  for(const d of idx){
    indexReport(d);
    const shell=d.s?cards.get(d.i):communityCard(d);
    if(!d.s){
      cards.set(d.i,shell);
      $('.grid',group).append(shell);
    }
    $('.card-title',shell).textContent=d.t;
    if(d.summary) $('.card-sum',shell).textContent=d.summary.replace(/\[\[\d+\]\]/g,'').slice(0,260);
    $('.by',shell).textContent=d.names.length>2?d.names[0]+' and '+(d.names.length-1)+' others':d.names.join(' and ');
    if($('.card-sub',shell)) $('.card-sub',shell).textContent=d.st;
  }
  if(update.community.length) ui.groups.append(group);
  $('.chip[data-area=""] b').textContent=String(idx.length);
  $('#publication-total').textContent=String(idx.length);
  $('#community-count').textContent=update.community.length?' and '+plural(update.community.length,'published community solution','published community solutions'):'';
  $('#reset').textContent='Show all '+idx.length+' solutions';
  ui.q.placeholder='Search by title, author, keyword or SDG';
  render();
}

const ui = {
  q: $('#q'), form: $('#search-form'), clear: $('#clear'), status: $('#status'), flat: $('#flat'),
  groups: $('#groups'), ddHits: $('#dd-hits'), empty: $('#empty'), emptyMsg: $('#empty-msg'), controls: $('#controls'), results: $('#results'),
};
const state = { q: '', area: '', sdg: 0 };

// ---------------------------------------------------------------- full text, fetched on first search
let full = null;
let fullLoading = null;
idx.forEach(indexReport);
function loadFull() {
  if (!fullLoading) {
    fullUnavailable = false;
    fullLoading = fetch(__FULLTEXT__, {signal: AbortSignal.timeout(10000)})
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((json) => {
        full = {};
        fullSource=json; idx.forEach(indexReport);
        if (state.q) render();
      })
      .catch(() => {
        fullUnavailable = true;
        fullLoading = null;
        if (state.q) render();
      });
  }
  return fullLoading;
}

// ---------------------------------------------------------------- matching
const STOP = new Set(['the', 'and', 'of', 'in', 'for', 'a', 'an', 'to', 'on', 'with', 'by', 'is', 'or', 'at', 'from']);
function stem(t) {
  if (t.length >= 6 && t.endsWith('ing')) return t.slice(0, -3);
  if (t.length >= 6 && t.endsWith('ies')) return t.slice(0, -3);
  if (t.length >= 5 && (t.endsWith('ed') || t.endsWith('es'))) return t.slice(0, -2);
  if (t.length >= 4 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}
const escRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function terms(q) {
  const all = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  const kept = all.filter((t) => !STOP.has(t));
  return (kept.length ? kept : all).map((t) => ({ t, rx: new RegExp(`(^|[^a-z0-9])${escRx(stem(t))}`, 'g') }));
}
function score(d,ts,phrase){
  const total=d.search.score(normalize(phrase));
  if(!total)return null;
  const viaText=ts.filter(({rx})=>{rx.lastIndex=0;return !rx.test(fold([d.t,d.st,d.au,d.a,d.h].join(' ')));});
  return {total,viaText};
}

// ---------------------------------------------------------------- highlighting
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function marked(text, ts) {
  const f = fold(text);
  const spans = [];
  for (const { rx } of ts) {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(f))) {
      const start = m.index + m[1].length;
      let end = start + m[0].length - m[1].length;
      while (end < f.length && /[a-z0-9]/.test(f[end])) end++; // mark the whole word
      spans.push([start, end]);
      if (rx.lastIndex === m.index) rx.lastIndex++;
    }
  }
  if (!spans.length) return null;
  spans.sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [s, e] of spans) {
    if (s < at) continue;
    out += `${escHtml(text.slice(at, s))}<mark>${escHtml(text.slice(s, e))}</mark>`;
    at = e;
  }
  return out + escHtml(text.slice(at));
}

function snippet(d, term, skipBrief) {
  for (const sec of full[d.i]) {
    if (skipBrief && sec.h === 'In brief') continue;
    term.rx.lastIndex = 0;
    const m = term.rx.exec(sec.f);
    if (!m) continue;
    const pos = m.index + m[1].length;
    let start = Math.max(0, pos - 70);
    let end = Math.min(sec.t.length, pos + 110);
    if (start > 0) start = sec.t.indexOf(' ', start) + 1 || start;
    if (end < sec.t.length) end = sec.t.lastIndexOf(' ', end) || end;
    const text = sec.t.slice(start, end);
    return { h: sec.h, html: `${start > 0 ? '…' : ''}${marked(text, [term]) || escHtml(text)}${end < sec.t.length ? '…' : ''}` };
  }
  return null;
}

// ---------------------------------------------------------------- rendering
function decorate(card, d, ts, result) {
  const c = card.cloneNode(true);
  if (ts.length) {
    const match=matchedAuthor(d,state.q);
    if(match) {
      const by=$('.by',c), mark=document.createElement('mark');
      mark.textContent=match;
      by.replaceChildren(mark);
      if(d.names.length>1) by.append(' + '+(d.names.length-1)+' more');
    }
    const title = $('.card-title', c);
    const sum = $('.card-sum', c);
    const sub = $('.card-sub', c);
    const mt = marked(title.textContent, ts);
    if (mt) title.innerHTML = mt;
    if (sub) { const ms = marked(sub.textContent, ts); if (ms) sub.innerHTML = ms; }
    const msum = marked(sum.textContent, ts);
    if (msum) sum.innerHTML = msum;
    if (result.viaText.length && full) {
      const sn = snippet(d, result.viaText[0], Boolean(msum));
      if (sn) {
        const hit = document.createElement('span');
        hit.className = 'card-hit';
        hit.innerHTML = `${sn.h ? `<b>${escHtml(sn.h)}</b>` : ''}${sn.html}`;
        sum.after(hit);
      }
    }
  }
  return c;
}

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }

function render() {
  const { q, area, sdg } = state;
  const active = Boolean(q.trim() || area || sdg);
  html.classList.remove('is-filtering');
  ui.clear.hidden = !q;
  for (const chip of $$('.chip')) {
    const on = chip.dataset.area === area;
    chip.classList.toggle('is-on', on);
    chip.setAttribute('aria-pressed', String(on));
  }
  for (const b of $$('.sdg-b')) {
    const on = Number(b.dataset.sdg) === sdg;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  $('.sdg-row').classList.toggle('has-on', Boolean(sdg));

  if (!active) {
    ui.groups.hidden = false;
    ui.flat.hidden = true;
    ui.empty.hidden = true;
    ui.status.classList.remove('is-searching');
    ui.flat.replaceChildren();
    ui.status.textContent = '';
    ui.status.hidden = true;
    ui.ddHits.hidden = true;
    return;
  }
  const ts = terms(q);
  const phrase = fold(q).trim();
  const list = [];
  for (const d of idx) {
    if (area && d.a !== area && !d.as.includes(area)) continue;
    if (sdg && !d.g.includes(sdg)) continue;
    if (ts.length) {
      const r = score(d, ts, phrase);
      if (r) list.push([r.total + (area && d.a === area ? 0.5 : 0), d, r]);
    } else {
      list.push([area && d.a === area ? 1 : 0, d, { viaText: [] }]);
    }
  }
  list.sort((x, y) => y[0] - x[0] || x[1].t.localeCompare(y[1].t));

  ui.groups.hidden = true;
  ui.flat.hidden = !list.length;
  const pending = communityPending || (ts.length && !full && !fullUnavailable);
  const waiting = Boolean(pending && !list.length);
  ui.empty.hidden = Boolean(list.length) || waiting;
  ui.status.classList.toggle('is-searching', waiting);
  ui.flat.replaceChildren(...list.map(([, d, r]) => decorate(cards.get(d.i), d, ts, r)));

  const where = [area && `in ${area}`, sdg && `for SDG ${sdg} · ${SDGS[sdg][0]}`].filter(Boolean).join(' ');
  ui.status.hidden = false;
  ui.status.innerHTML = list.length
    ? `<b>${plural(list.length, 'solution', 'solutions')}</b>${q.trim() ? ` for “${escHtml(q.trim())}”` : ''} ${escHtml(where)}${pending ? '<span class="pending"> · searching…</span>' : ''}`
    : waiting ? 'Searching published solutions…' : '';
  if (!list.length && !waiting) {
    ui.emptyMsg.textContent = fullUnavailable
      ? 'Full text is temporarily unavailable. Try a title or author.'
      : `No solution ${q.trim() ? `mentions “${q.trim()}”` : 'matches'}${where ? ` ${where}` : ''}. Try a broader word, or clear the filters.`;
  }
  ui.ddHits.hidden=true;
  if(ts.length&&!full&&!fullUnavailable) loadFull();
}

// ---------------------------------------------------------------- url state
function readUrl() {
  const p = new URLSearchParams(page.location.search);
  state.q = p.get('q') || '';
  state.area = areaBySlug.get(p.get('area') || '') || '';
  const g = Number(p.get('sdg'));
  state.sdg = SDGS[g] ? g : 0;
  ui.q.value = state.q;
}
function writeUrl(push) {
  const p = new URLSearchParams();
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.area) p.set('area', areaSlug(state.area));
  if (state.sdg) p.set('sdg', String(state.sdg));
  if (embedded) {
    window.frameElement.dispatchEvent(new CustomEvent('libraryFilters', {
      detail: { search: p.toString(), replace: !push },
    }));
    return;
  }
  const url = `${location.pathname}${p.toString() ? `?${p}` : ''}`;
  if (url === location.pathname + location.search) return;
  history[push ? 'pushState' : 'replaceState'](null, '', url);
}

function bringResultsIntoView() {
  const filtersHeight = getComputedStyle(ui.controls).position === 'sticky' ? ui.controls.offsetHeight : 0;
  const top = Math.max(0, ui.results.getBoundingClientRect().top + scrollY - $('.bar').offsetHeight - filtersHeight - 12);
  if (scrollY > top + 4 || ui.controls.getBoundingClientRect().top > innerHeight * 0.6) {
    scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

// ---------------------------------------------------------------- events
let typing = 0;
ui.q.addEventListener('input', () => {
  state.q = ui.q.value;
  clearTimeout(typing);
  render();
  typing = setTimeout(() => writeUrl(false), 300);
});
ui.q.addEventListener('focus', () => { loadFull(); }, { once: true });
ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  writeUrl(true);
  ui.q.blur();
  bringResultsIntoView();
});
ui.clear.addEventListener('click', () => {
  state.q = '';
  ui.q.value = '';
  render();
  writeUrl(true);
  ui.q.focus();
});
$('#reset').addEventListener('click', () => {
  Object.assign(state, { q: '', area: '', sdg: 0 });
  ui.q.value = '';
  render();
  writeUrl(true);
});
for (const chip of $$('.chip')) {
  chip.addEventListener('click', () => {
    state.area = chip.dataset.area === state.area ? '' : chip.dataset.area;
    render();
    writeUrl(true);
    bringResultsIntoView();
  });
}
for (const b of $$('.sdg-b')) {
  b.addEventListener('click', () => {
    const n = Number(b.dataset.sdg);
    state.sdg = state.sdg === n ? 0 : n;
    render();
    writeUrl(true);
    bringResultsIntoView();
  });
}
for (const seg of $$('.spectrum .seg, .area-tile')) {
  seg.addEventListener('click', (e) => {
    e.preventDefault();
    state.area = seg.dataset.area;
    render();
    writeUrl(true);
    bringResultsIntoView();
  });
}
addEventListener('popstate', () => { readUrl(); render(); });
addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    ui.q.focus();
    ui.q.select();
  } else if (e.key === 'Escape' && document.activeElement === ui.q) {
    if (ui.q.value) { ui.clear.click(); } else ui.q.blur();
  }
});

// Sticky controls keep the same geometry throughout the scroll. Changing their
// height at the sticky threshold caused scroll anchoring / observer feedback.

if (embedded) {
  const app = parent.document.documentElement;
  const syncTheme = () => { html.dataset.theme = app.classList.contains('dark') ? 'dark' : 'light'; };
  const observer = new MutationObserver(syncTheme);
  observer.observe(app, { attributes: true, attributeFilter: ['class'] });
  syncTheme();
  addEventListener('pagehide', () => observer.disconnect());
  addEventListener('libraryLocation', () => {
    clearTimeout(typing);
    const before = { ...state };
    readUrl();
    if (state.q !== before.q || state.area !== before.area || state.sdg !== before.sdg) render();
  });
} else {
  themeToggle($('#theme'));
}
readUrl();
render();
if (embedded) window.frameElement.dispatchEvent(new Event('libraryReady'));
refresh();
addEventListener('pageshow',e=>{if(e.persisted)refresh();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden&&state.q)refresh();},60000);
// Back from a solution with the browser's own back button lands where the visitor left.
addEventListener('pageshow', (e) => { if (e.persisted) { readUrl(); render(); } });
