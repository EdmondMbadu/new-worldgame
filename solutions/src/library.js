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
for (const d of idx) {
  d.f = {
    t: fold(d.t), st: fold(d.st), au: fold(d.au), a: fold([d.a, ...d.as].join(' · ')),
    g: fold(d.g.map((n) => `sdg ${n} ${SDGS[n][0]}`).join(' · ')), h: fold(d.h),
  };
}

// The Project Drawdown guide's solutions, so a search can point into it as well.
const ddIdx = JSON.parse($('#dd-idx')?.textContent || '[]').map(([slug, name, parts]) => ({ slug, name, f: fold(`${name} ${parts}`) }));
const DD = `${BASE}/drawdown/`;
// Engineering for Change's products, fetched with the full text on first search.
let e4c = null;
let e4cLoading = null;
function loadE4C() {
  if (!e4cLoading) {
    e4cLoading = fetch(__E4C_INDEX__)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((rows) => {
        e4c = rows.map(([anchor, sector, name, extra]) => ({ anchor, sector, name, f: fold(name), x: extra }));
        if (state.q) render();
      })
      .catch(() => { e4cLoading = null; });
  }
  return e4cLoading;
}
// The Granary of Solutions guide's solutions and banks, likewise.
let gr = null;
let grLoading = null;
function loadGranary() {
  if (!grLoading) {
    grLoading = fetch(__GR_INDEX__)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((rows) => {
        gr = rows.map(([anchor, name, extra]) => ({ anchor, name, f: fold(name), x: extra }));
        if (state.q) render();
      })
      .catch(() => { grLoading = null; });
  }
  return grLoading;
}
const GR = `${BASE}/granary/`;
// The UNDP solutions-mapping guide's posts, likewise.
let un = null;
let unLoading = null;
function loadUndp() {
  if (!unLoading) {
    unLoading = fetch(__UN_INDEX__)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((rows) => {
        un = rows.map(([anchor, name, extra]) => ({ anchor, name, f: fold(name), x: extra }));
        if (state.q) render();
      })
      .catch(() => { unLoading = null; });
  }
  return unLoading;
}
const UN = `${BASE}/undp/`;

const ui = {
  q: $('#q'), form: $('#search-form'), clear: $('#clear'), status: $('#status'), flat: $('#flat'),
  groups: $('#groups'), ddHits: $('#dd-hits'), empty: $('#empty'), emptyMsg: $('#empty-msg'), controls: $('#controls'), results: $('#results'),
};
const state = { q: '', area: '', sdg: 0 };

// ---------------------------------------------------------------- full text, fetched on first search
let full = null;
let fullLoading = null;
function loadFull() {
  if (!fullLoading) {
    fullLoading = fetch(__FULLTEXT__)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((json) => {
        full = {};
        for (const [id, secs] of Object.entries(json)) full[id] = secs.map(([h, t]) => ({ h, t, f: fold(t) }));
        if (state.q) render();
      })
      .catch(() => { fullLoading = null; });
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
// Titles, authors, areas and headings are in the page; summaries and full text arrive on first search.
const WEIGHTS = [['t', 12], ['st', 7], ['a', 6], ['au', 6], ['g', 4], ['h', 2]];
const hits = (rx, s) => { rx.lastIndex = 0; return rx.test(s); };

function score(d, ts, phrase) {
  let total = 0;
  const viaText = [];
  for (const term of ts) {
    let best = 0;
    for (const [k, w] of WEIGHTS) if (w > best && hits(term.rx, d.f[k])) best = w;
    if (best < 3 && full && full[d.i]) {
      let n = 0;
      let inBrief = false;
      for (const sec of full[d.i]) {
        term.rx.lastIndex = 0;
        while (term.rx.exec(sec.f) && n < 20) { n++; if (sec.h === 'In brief') inBrief = true; }
      }
      if (n && !best) viaText.push(term);
      if (n) best = Math.max(best, 1 + Math.min(n, 12) * 0.25 + (inBrief ? 1.5 : 0));
    }
    if (!best) return null;
    total += best;
  }
  if (phrase.length > 3 && d.f.t.includes(phrase)) total += 12;
  return { total, viaText };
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
  ui.empty.hidden = Boolean(list.length);
  ui.flat.replaceChildren(...list.map(([, d, r]) => decorate(cards.get(d.i), d, ts, r)));

  const where = [area && `in ${area}`, sdg && `for SDG ${sdg} · ${SDGS[sdg][0]}`].filter(Boolean).join(' ');
  const pending = ts.length && !full;
  ui.status.hidden = false;
  ui.status.innerHTML = list.length
    ? `<b>${plural(list.length, 'solution', 'solutions')}</b>${q.trim() ? ` for “${escHtml(q.trim())}”` : ''} ${escHtml(where)}${pending ? '<span class="pending"> · searching the full text…</span>' : ''}`
    : '';
  if (!list.length) {
    ui.emptyMsg.textContent = pending
      ? 'Searching the full text of every report…'
      : `No solution ${q.trim() ? `mentions “${q.trim()}”` : 'matches'}${where ? ` ${where}` : ''}. Try a broader word, or clear the filters.`;
  }
  renderGuides(ts, q.trim());
  if (ts.length && !full) loadFull();
  if (ts.length && !e4c) loadE4C();
  if (ts.length && !gr) loadGranary();
  if (ts.length && !un) loadUndp();
}

// Matches in the reading guides (Project Drawdown, Engineering for Change), shown above the results.
function guideLine(label, href, found, link, moreHref, ts) {
  const shown = found.slice(0, 4).map((d) => `<a href="${link(d)}">${marked(d.name, ts) || escHtml(d.name)}</a>`).join(', ');
  const more = found.length > 4 ? ` and <a href="${moreHref}">${found.length - 4} more</a>` : '';
  return `<span class="dd-hits-row"><a class="dd-hits-k" href="${href}">${label}</a> ${shown}${more}.</span>`;
}
function renderGuides(ts, q) {
  const rows = [];
  if (ts.length) {
    const dd = ddIdx.filter((d) => ts.every((term) => hits(term.rx, d.f)));
    if (dd.length) rows.push(guideLine('Project Drawdown, in brief', DD, dd, (d) => `${DD}#dd-${d.slug}`, `${DD}?q=${encodeURIComponent(q)}`, ts));
    if (e4c) {
      // Names first; maker and category only when the name alone finds nothing.
      let found = e4c.filter((d) => ts.every((term) => hits(term.rx, d.f)));
      if (!found.length) found = e4c.filter((d) => ts.every((term) => hits(term.rx, `${d.f} ${d.x}`)));
      if (found.length) {
        const sectors = [...new Set(found.map((d) => d.sector))];
        const more = sectors.length === 1 ? `${BASE}/e4c-${sectors[0]}/?q=${encodeURIComponent(q)}` : `${BASE}/e4c/`;
        rows.push(guideLine('Engineering for Change, in brief', `${BASE}/e4c/`, found, (d) => `${BASE}/e4c-${d.sector}/#${d.anchor}`, more, ts));
      }
    }
    if (gr) {
      let found = gr.filter((d) => ts.every((term) => hits(term.rx, d.f)));
      if (!found.length) found = gr.filter((d) => ts.every((term) => hits(term.rx, `${d.f} ${d.x}`)));
      if (found.length) rows.push(guideLine('Granary of Solutions, in brief', GR, found, (d) => `${GR}#${d.anchor}`, `${GR}?q=${encodeURIComponent(q)}`, ts));
    }
    if (un) {
      let found = un.filter((d) => ts.every((term) => hits(term.rx, d.f)));
      if (!found.length) found = un.filter((d) => ts.every((term) => hits(term.rx, `${d.f} ${d.x}`)));
      if (found.length) rows.push(guideLine('UNDP Solutions Mapping, in brief', UN, found, (d) => `${UN}#${d.anchor}`, `${UN}?q=${encodeURIComponent(q)}`, ts));
    }
  }
  ui.ddHits.hidden = !rows.length;
  ui.ddHits.innerHTML = rows.join('');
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
ui.q.addEventListener('focus', () => { loadFull(); loadE4C(); loadGranary(); loadUndp(); }, { once: true });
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
    readUrl();
    render();
  });
} else {
  themeToggle($('#theme'));
}
readUrl();
render();
// Back from a solution with the browser's own back button lands where the visitor left.
addEventListener('pageshow', (e) => { if (e.persisted) { readUrl(); render(); } });
