// Everyone: one place, one need, felt before it is solved.
//
//   place -> problem -> feel it -> the world -> preferred state -> way in -> brief
//
// Fuller's World Game method in seven steps: define the problem state, see it
// whole, set a preferred state, choose a strategy. Built on Unmet's data and
// model; the map is a fork of Unmet's map with lights instead of a colour lens.
import { createMap } from './map.js';
import { assess } from '../model.js';
import { needById } from '../needs.js';
import { countryName } from '../i18n.js';
import { esc } from '../panel.js';
import { ranked, feel, darkness, future, targetRange, shareLacking } from './story.js';
import { STRATEGIES } from './strategies.js';
import { buildBrief } from './brief.js';
import { themeToggle } from '../theme.js';
import { t, STEPS, meaning, WITNESS, headline, perLine, paceLine, goalSentence, measureLine, fmt, baseOf, cap } from './words.js';

const cfg = window.EVERYONE;
const $ = (id) => document.getElementById(id);
const small = matchMedia('(max-width: 899px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const thisYear = new Date().getFullYear();
const [minYear, maxYear] = targetRange(thisYear);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
const STARTER_HANDOFF = 'gsl.everyone.handoff.v1';
const SAVE = 'everyone.v1';

// ---------- state ----------
const query = new URLSearchParams(location.search);
const saved = (() => { try { return JSON.parse(sessionStorage.getItem(SAVE) || 'null') || {}; } catch { return {}; } })();
const state = {
  step: 'place',
  country: null, // ISO3
  pin: null, // { lat, lon, label, x, y }
  need: null,
  witness: '',
  target: Math.min(maxYear, Math.max(minYear, 2035)),
  goalSet: false,
  strategy: null, // strategy id, or 'own'
  own: '',
  ...pickSaved(saved),
};
function pickSaved(s) {
  const out = {};
  for (const k of ['witness', 'own']) if (typeof s[k] === 'string') out[k] = s[k].slice(0, 2000);
  return out;
}
function persist() {
  try { sessionStorage.setItem(SAVE, JSON.stringify({ witness: state.witness, own: state.own })); } catch { /* private mode */ }
}

let geo = null, data = null, byId = {}, places = [];
const outlines = new Map();
let token = 0; // bumps on every step change, so a finished animation never acts on a step that has moved on
let counterRaf = 0;
const set = small.matches ? 's' : 'l';

const pickable = () => state.step === 'place' || state.step === 'problem';
const onPick = (who) => { if (who && pickable() && data) setPlace(geo.countries[who - 1].id, null); };
onPick.enabled = pickable;
const map = createMap($('map'), { reducedMotion: reduced, onPick, onHover: hover, onView: placePin });
themeToggle($('theme'), { onChange: () => map.retheme() });

// ---------- loading ----------
const get = (path, as) => fetch(`${cfg.s}/${path}`).then((r) => { if (!r.ok) throw new Error(path); return r[as](); });
const landP = get(`geo/dots-${set}.land.bin`, 'arrayBuffer');
const xyP = get(`geo/dots-${set}.xy.bin`, 'arrayBuffer');
const dataP = get(cfg.data, 'json');

boot().catch((error) => { console.error(error); toast('The data did not load. Check your connection and reload.', true); });

async function boot() {
  renderRail();
  $('story').innerHTML = placeHtml();
  mountSearch($('search'));
  geo = await get('geo/map.json', 'json');
  geo.countries.forEach((c, i) => { c.i = i + 1; byId[c.id] = c; });
  places = geo.countries.filter((c) => c.id !== 'ATA').map((c) => ({ c, names: [norm(c.name), norm(c.id), norm(countryName(c, 'fr'))], capital: norm(c.capital) }));
  map.setGeo(geo);
  layout(false);
  const wanted = byId[(query.get('c') || '').toUpperCase()];
  const landed = performance.now();
  if (wanted) {
    const [land, xy] = await Promise.all([landP, xyP]);
    map.setLand(land, geo.sets[set]); map.setXY(xy, geo.sets[set]); map.showMap();
  } else {
    map.setLand(await landP, geo.sets[set]);
    xyP.then((xy) => { map.setXY(xy, geo.sets[set]); setTimeout(() => map.unfold(), Math.max(0, 2200 - (performance.now() - landed))); });
  }
  data = await dataP;
  if (data.meta.sample) document.body.insertAdjacentHTML('beforeend', '<div class="sample mono">Sample data · these numbers are invented</div>');
  $('f-source').textContent = `World Bank WDI · fetched ${new Date(data.meta.fetched).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  $('chips').innerHTML = chipsHtml();
  if (wanted) restore(wanted.id);
}

/** Opens a shared or reloaded link at the step it names. */
function restore(id) {
  state.country = id;
  const ll = (query.get('ll') || '').split(',').map(Number);
  const city = (query.get('city') || '').slice(0, 60);
  if (city && ll.length === 2 && ll.every(Number.isFinite)) {
    const d = map.nearestDot(ll[1], ll[0], byId[id].i);
    if (d) state.pin = { lat: ll[0], lon: ll[1], label: city, x: d.x, y: d.y };
  }
  if (city && !state.pin) state.pin = { label: city, lat: null, lon: null, x: null, y: null };
  const n = query.get('n');
  if (needById[n] && data.series[n]) state.need = n;
  const y = +query.get('y');
  if (y >= minYear && y <= maxYear) state.target = y;
  const s = query.get('s');
  if (state.need && (s === 'own' || STRATEGIES[state.need]?.some((x) => x.id === s))) state.strategy = s;
  const want = query.get('step');
  state.goalSet = !!state.need && ['act', 'brief'].includes(want);
  const allowed = reachable();
  go(allowed.includes(want) ? want : state.need ? 'feel' : 'problem', { replace: true });
}

// ---------- names ----------
// Names that take an article in a sentence: "in the United States", "the Philippines is…".
const THE = new Set(['USA', 'GBR', 'ARE', 'NLD', 'PHL', 'GMB', 'BHS', 'CAF', 'DOM', 'CZE', 'COM', 'MDV', 'MHL', 'SLB', 'SYC', 'VAT', 'CYM', 'FLK', 'TCA', 'VGB', 'VIR']);
const nameOf = (id) => `${THE.has(id) ? 'the ' : ''}${countryName(byId[id], 'en')}`;
const placeName = () => (state.pin?.label ? `${state.pin.label}, ${byId[state.country].name}` : nameOf(state.country));
const shortPlace = () => state.pin?.label || nameOf(state.country);
const povertyLine = () => data?.needs.poverty?.line || '3.00';

// ---------- steps ----------
function reachable() {
  const out = ['place'];
  if (state.country) out.push('problem');
  if (state.country && state.need) out.push('feel', 'world', 'future');
  if (state.need && state.goalSet) out.push('act');
  if (state.need && state.goalSet && state.strategy && (state.strategy !== 'own' || state.own.trim())) out.push('brief');
  return out;
}

function go(step, { replace = false } = {}) {
  if (!reachable().includes(step)) return;
  const was = state.step;
  state.step = step;
  const mine = ++token;
  cancelAnimationFrame(counterRaf);
  document.body.dataset.step = step;
  renderRail();
  const story = $('story');
  story.classList.remove('in');
  void story.offsetWidth;
  story.innerHTML = STEP_HTML[step]();
  story.classList.add('in');
  story.scrollTop = 0;
  if (small.matches && was !== step && step !== 'place') window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  if (step === 'place') { mountSearch($('search')); $('chips').innerHTML = chipsHtml(); }
  writeUrl(replace);
  // The map's choreography sets what the camera should frame, so it runs before the camera moves.
  STEP_MAP[step]?.(mine);
  layout(true);
  placePin();
  STEP_AFTER[step]?.(mine);
  story.querySelector('h1, h2')?.focus({ preventScroll: true });
}

function writeUrl(replace) {
  const q = new URLSearchParams();
  if (state.country) q.set('c', state.country);
  if (state.pin?.label) { q.set('city', state.pin.label); if (state.pin.lat != null) q.set('ll', `${state.pin.lat.toFixed(3)},${state.pin.lon.toFixed(3)}`); }
  if (state.need) q.set('n', state.need);
  if (state.need && state.goalSet) q.set('y', state.target);
  if (state.strategy) q.set('s', state.strategy);
  if (state.step !== 'place') q.set('step', state.step);
  const s = q.toString();
  const url = location.pathname + (s ? `?${s}` : '');
  if (url !== location.pathname + location.search) history[replace ? 'replaceState' : 'pushState']({ step: state.step }, '', url);
  document.title = state.country ? `${state.need ? `${t.needs[state.need].name} · ` : ''}${placeName()} · Everyone` : 'Everyone · Make the world work for everyone';
}
addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search);
  const step = q.get('step') || 'place';
  if (step === 'place') { state.step = 'place'; return go('place', { replace: true }); }
  if (reachable().includes(step)) go(step, { replace: true });
});

function setPlace(id, pin) {
  if (!byId[id]) return;
  if (id !== state.country) { state.need = null; state.goalSet = false; state.strategy = null; }
  state.country = id;
  state.pin = pin;
  loadOutline(id);
  if (map.mode !== 'map') {
    // Still on the globe: open it out first, then fly in.
    map.unfold();
    const mine = ++token;
    const ready = () => { if (mine !== token) return; if (map.mode === 'map') go('problem'); else setTimeout(ready, 120); };
    return ready();
  }
  go('problem');
}
function setNeed(id) {
  if (state.need !== id) { state.goalSet = false; state.strategy = null; }
  state.need = id;
  go('feel');
}

// ---------- map choreography ----------
const selectedIndex = () => byId[state.country]?.i || 0;
const outlineOf = (id) => outlines.get(id);
function loadOutline(id) {
  if (outlines.has(id)) return;
  get(`geo/outlines/${id}.txt`, 'text').then((d) => { outlines.set(id, d); if (id === state.country) map.setOutline(byId[id].i, d); }).catch(() => {});
}
/** Only the chosen country carries lights; the rest of the world stays neutral. */
function onlyHere() {
  const arr = new Array(geo.countries.length + 1);
  const a = assess(data, state.need, state.country, thisYear);
  arr[selectedIndex()] = a.state === 'none' ? null : a.state === 'met' ? 0 : shareLacking(needById[state.need], a.value);
  return arr;
}
function focusHere() {
  map.select(selectedIndex(), outlineOf(state.country), { focusOn: true, at: state.pin?.x != null ? [state.pin.x, state.pin.y] : null });
}
const STEP_MAP = {
  place() { map.select(0); map.setPeers([]); map.setDark(null); },
  problem() { focusHere(); map.setPeers([]); map.setDark(null); map.lights(0, 0); },
  async feel(mine) {
    focusHere(); map.setPeers([]);
    map.setDark(onlyHere()); map.lights(0, 0);
    await wait(1500);
    if (mine !== token) return;
    $('feel-cue')?.classList.add('gone');
    runCounter(mine);
    await map.lights(1, 4200);
    if (mine !== token) return;
    revealFeel(mine);
  },
  async world(mine) {
    map.select(selectedIndex(), outlineOf(state.country), { focusOn: false });
    const ids = [null, ...geo.countries.map((c) => c.id)];
    map.setDark(darkness(data, state.need, ids, thisYear));
    map.setPeers([]);
    map.lights(0, 0);
    await wait(900);
    if (mine !== token) return;
    await map.lights(1, 3400, true);
    if (mine !== token) return;
    const f = feelOf();
    map.setPeers(f.peers.map((p) => byId[p.id]?.i).filter(Boolean));
    document.querySelectorAll('.story .later').forEach((el) => el.classList.add('shown'));
  },
  future() { focusHere(); map.setPeers([]); map.setDark(onlyHere()); map.lights(state.goalSet ? 0 : 1, 0); },
  act() { focusHere(); map.setPeers([]); map.setDark(onlyHere()); map.lights(0, 0); },
  brief() { focusHere(); map.setPeers([]); map.setDark(onlyHere()); map.lights(0, 0); },
};

// ---------- the feel-it counter ----------
function runCounter(mine) {
  const el = $('counter');
  if (!el) return;
  const f = feelOf();
  const total = f.a.people;
  const tick = () => {
    if (mine !== token) return;
    const p = map.progress;
    if (total != null) {
      const n = total * p;
      el.textContent = n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : Math.round(n).toLocaleString('en-US');
    } else if (f.perCount != null) el.textContent = String(Math.round(f.perCount * p));
    if (p < 0.999) counterRaf = requestAnimationFrame(tick);
    else el.textContent = total != null ? fmt.people(total) : String(f.perCount);
  };
  counterRaf = requestAnimationFrame(tick);
}
async function revealFeel(mine) {
  const parts = [...document.querySelectorAll('.story .later')];
  for (const el of parts) {
    if (mine !== token) return;
    el.classList.add('shown');
    if (el.classList.contains('grid100')) fillGrid(el);
    await wait(el.dataset.pause ? +el.dataset.pause : 650);
  }
}
function fillGrid(el) {
  const dots = el.querySelectorAll('i');
  dots.forEach((d, i) => { d.style.transitionDelay = reduced ? '0s' : `${(i % 10) * 0.03 + Math.floor(i / 10) * 0.05}s`; d.classList.add('on'); });
}

// ---------- data per step ----------
let feelCache = null;
function feelOf() {
  const key = `${state.country}|${state.need}`;
  if (feelCache?.key !== key) {
    const f = feel(data, state.need, state.country, thisYear);
    const need = needById[state.need];
    const words = t.needs[state.need];
    f.peers = f.peers.filter((p) => byId[p.id]).map((p) => ({ ...p, name: byId[p.id].name, toLabel: need.kind === 'rate' ? `${fmt.num(p.toValue, 0)} ${words.unit}` : fmt.pct(need.kind === 'lack' ? 100 - p.toValue : p.toValue), fromLabel: need.kind === 'rate' ? `${fmt.num(p.fromValue, 0)} ${words.unit}` : fmt.pct(need.kind === 'lack' ? 100 - p.fromValue : p.fromValue) }));
    feelCache = { key, f };
  }
  return feelCache.f;
}
const strategyOf = () => STRATEGIES[state.need]?.find((s) => s.id === state.strategy) || null;

// ---------- html ----------
const arrow = '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 11h14M12 5l6 6-6 6"/></svg>';
const eyebrow = (n, label, extra = '') => `<div class="eyebrow mono"><span>${String(n).padStart(2, '0')} / 07</span><b>${esc(label)}</b>${extra ? `<span class="mut">· ${esc(extra)}</span>` : ''}</div>`;
const back = (step, label) => `<button class="back-link mono" data-go="${step}">← ${esc(label)}</button>`;
const next = (label, attrs = '', cls = '') => `<button class="next ${cls}" ${attrs}><span>${esc(label)}</span>${arrow}</button>`;

function chipsHtml() {
  if (!geo) return '';
  return ['COD', 'NGA', 'HTI', 'IND'].filter((id) => byId[id]).map((id) => `<button class="chip mono" data-country="${id}">${esc(nameOf(id))}</button>`).join('');
}

function placeHtml() {
  return `<section class="hero">
    <div class="eyebrow mono"><span>A World Game for one place</span></div>
    <h1 tabindex="-1">Make the world work for <em>everyone.</em></h1>
    <p class="lede">Buckminster Fuller asked how to make the world work for 100% of humanity. Start with one place you care about. Feel what is missing there. Then choose what you will do about it.</p>
    <div class="label mono"><span>01 / <b>Where is your concern?</b></span></div>
    <div id="search"></div>
    <div class="label mono" style="margin-top:26px"><span>Or start with</span><span class="mut">or click the map</span></div>
    <div class="chips" id="chips">${chipsHtml()}</div>
    <button class="why-link mono" data-act="why-map">Why this map? →</button>
  </section>`;
}

function stateTag(a) {
  const map = { backwards: 'Going backwards', flat: 'Not moving', century: 'Not this century', few: 'Pace unknown', closing: a.due ? 'Within reach' : `On pace for ${a.arrival}` };
  return map[a.reason] || '';
}
function shareBar(need, a) {
  const s = shareLacking(need, a.value);
  if (s == null) return '';
  const w = need.kind === 'rate' ? Math.max(1.5, s * 100) : s * 100;
  return `<span class="bar" aria-hidden="true"><i style="width:${(100 - w).toFixed(1)}%"></i><b style="width:${w.toFixed(1)}%"></b></span>`;
}
function needCard(a, rank) {
  const need = needById[a.need];
  const h = headline(a.need, a, povertyLine(), '');
  return `<button class="need-card ${rank != null ? 'lead' : ''} s-${a.reason}" data-need="${a.need}">
    <span class="nc-top mono">${rank != null ? `<b>${rank + 1}</b>` : ''}<span>${esc(t.needs[a.need].name)}</span><span class="tag">${esc(stateTag(a))}</span></span>
    <span class="nc-big">${h.big ? `<strong>${esc(h.big)}</strong> ${esc(h.unit)} ${esc(h.rest)}` : esc(h.rest)}<span class="mut"> · ${a.year}</span></span>
    ${shareBar(need, a)}
  </button>`;
}

function problemHtml() {
  const name = nameOf(state.country);
  const r = ranked(data, state.country, thisYear);
  const top = r.open.slice(0, 3), rest = r.open.slice(3);
  let body;
  if (!r.known || !r.measured) {
    body = `<h2 tabindex="-1">There is no public data for <em>${esc(name)}</em>.</h2>
      <p class="lede">The World Bank does not publish these indicators here. That is a gap in what the world measures, not proof that needs are met. Choose a nearby country, or click one on the map.</p>`;
  } else if (!top.length) {
    body = `<h2 tabindex="-1">Every measured basic need is met in <em>${esc(name)}</em>.</h2>
      <p class="lede">All ${r.measured} needs the World Bank measures here reach the goal. Keeping it that way is the work now. To feel a problem the world has not solved yet, choose another place.</p>`;
  } else {
    body = `<h2 tabindex="-1">In ${esc(shortPlace())}, ${top.length === 1 ? 'this need is' : `these ${top.length === 2 ? 'two' : 'three'} are`} furthest from <em>everyone</em>.</h2>
      <p class="lede">Choose the one you want to work on.</p>
      ${state.pin ? `<p class="fine">Figures are for all of ${esc(name)}. The World Bank does not publish them city by city. You will add what you see in ${esc(state.pin.label)} yourself.</p>` : ''}
      <div class="cards">${top.map((a, i) => needCard(a, i)).join('')}</div>
      ${rest.length ? `<details class="more"><summary class="mono">${rest.length} more unmet ${rest.length === 1 ? 'need' : 'needs'} here</summary><div class="cards">${rest.map((a) => needCard(a)).join('')}</div></details>` : ''}
      <p class="fine mut">Ranked by how far each is from everyone, and whether it is closing. ${r.met.length} of ${r.open.length + r.met.length} measured needs are met here.</p>`;
  }
  return `${back('place', 'Choose another place')}${eyebrow(2, 'The problem', placeName())}${body}`;
}

function feelHtml() {
  const f = feelOf();
  const a = f.a, need = f.need, words = t.needs[need.id];
  const name = nameOf(state.country);
  const h = headline(need.id, a, povertyLine(), name);
  const [p1, p2] = paceLine(a, thisYear);
  const grid = f.perCount != null && need.kind !== 'rate'
    ? `<div class="later grid100" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<i class="${i < f.perCount ? 'off' : ''}"></i>`).join('')}</div>`
    : '';
  const big = h.big
    ? `<div class="counter-wrap"><span class="counter" id="counter">0.0 million</span><span class="counter-unit">people</span></div><p class="big-line">${esc(h.rest)}.</p>`
    : need.kind === 'rate'
      ? `<div class="counter-wrap"><span class="counter" id="counter">0</span><span class="counter-unit">of every 1,000</span></div><p class="big-line">children born in ${esc(name)} die before they turn five.</p>`
      : `<div class="counter-wrap"><span class="counter" id="counter">0</span><span class="counter-unit">of every 100</span></div><p class="big-line">${esc(lackPhrase(need.id))} in ${esc(name)}.</p>`;
  const then = f.then && f.then.delta > 0 && f.then.people > 0
    ? `<div class="later then"><div><span class="mono mut">${f.then.year}</span><strong>${esc(fmt.people(f.then.people))}</strong></div><div><span class="mono mut">${a.year}</span><strong>${esc(fmt.people(a.people))}</strong></div><p>${esc(fmt.people(f.then.delta))} more people than ${a.year - f.then.year} years ago.</p></div>`
    : '';
  return `${back('problem', 'Other needs')}${eyebrow(3, 'Feel it', `${words.name} · ${placeName()}`)}
    <p class="cue mono" id="feel-cue">Imagine every light in ${esc(name)} on.</p>
    <h2 class="sr" tabindex="-1">${esc(words.name)} in ${esc(name)}</h2>
    ${big}
    ${f.perCount != null && need.kind !== 'rate' ? `<p class="later per" data-pause="400">${esc(perLine(f, name))}</p>` : ''}
    ${grid}
    <div class="later pace s-${a.reason}"><strong>${esc(p1)}</strong> <span>${esc(p2)}</span></div>
    ${then}
    <div class="later meaning"><div class="label mono"><span>What it means</span></div><ul>${meaning(need.id, povertyLine()).map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>
    <div class="later witness" data-pause="0">
      <label class="label mono" for="witness"><span>What does this look like ${state.pin ? `in ${esc(state.pin.label)}` : 'where you are'}?</span><span class="mut">optional</span></label>
      <textarea id="witness" rows="4" maxlength="2000" placeholder="${esc(WITNESS[need.id])}">${esc(state.witness)}</textarea>
      <p class="fine mut">Your words become the first line of your brief. They stay in this browser until you choose to develop a solution.</p>
      ${next('See the whole Earth', 'data-go="world"')}
      <p class="fine mut src">${esc(t.sourceLine(data.needs[need.id]?.name || need.code, need.code))} Each dot is the same area of land; the dark share is the share of ${esc(baseOf(need.id))} without it.</p>
    </div>`;
}
function lackPhrase(needId) {
  return {
    birth: 'births have no skilled attendant',
    vaccines: 'infants miss the basic DTP vaccine',
    school: 'primary-age children are out of school',
    account: 'adults have no bank or mobile-money account',
  }[needId] || 'lack it';
}

function worldHtml() {
  const f = feelOf();
  const words = t.needs[state.need];
  const name = nameOf(state.country);
  const lack = typeof words.lack === 'function' ? words.lack(povertyLine()) : words.lack;
  const peers = f.peers.map((p) => `<li><div class="peer"><b>${esc(p.name)}</b><i>${esc(t.years(p.years))}</i>
      <span>From ${esc(p.fromLabel)} in ${p.fromYear} to ${esc(p.toLabel)} in ${p.toYear}${p.reached ? '' : ', still climbing'}.</span></div></li>`).join('');
  return `${back('feel', name)}${eyebrow(4, 'The whole Earth', words.name)}
    <h2 tabindex="-1">${esc(cap(name))} is <em>not alone</em> in this.</h2>
    ${f.world && lack ? `<div class="counter-wrap"><span class="counter">${esc(fmt.people(f.world.people))}</span><span class="counter-unit">people</span></div><p class="big-line">in the world ${esc(lack)}.</p>` : ''}
    <p class="lede">${f.countries} countries have not met this need yet. Seen whole, it is one problem with many local answers, and some of them already work.</p>
    <div class="later"><div class="label mono"><span><b class="gold">It has been done</b></span><span class="mut">lit in gold on the map</span></div>
    ${peers ? `<p class="fine">Countries that once stood where ${esc(name)} stands now:</p><ul class="peers">${peers}</ul>` : `<p class="fine">${esc(t.doneNone)}</p>`}</div>
    <div class="later">${next('Imagine it solved', 'data-go="future"')}</div>`;
}

function futureHtml() {
  const f = feelOf();
  const a = f.a;
  const words = t.needs[state.need];
  return `${back('world', 'The whole Earth')}${eyebrow(5, 'Preferred state', words.name)}
    <h2 tabindex="-1" id="goal-h">${esc(goalSentence(state.need, shortPlace()))} by <em id="goal-y">${state.target}</em>.</h2>
    <div class="slider">
      <input type="range" id="year" min="${minYear}" max="${maxYear}" step="1" value="${state.target}" aria-label="Target year">
      <div class="ticks mono"><span>${minYear}</span><span>2050</span><span>2075</span><span>${maxYear}</span></div>
    </div>
    <div id="timeline">${timelineHtml(a)}</div>
    <div id="asks">${asksHtml(a)}</div>
    <div class="commit">${state.goalSet ? next('Choose your way in', 'data-go="act"') : next('Make this the goal', 'data-act="commit"', 'gold')}</div>
    <p class="fine mut" id="commit-note">${state.goalSet ? 'This is the preferred state: everyone.' : 'Watch the lights.'}</p>`;
}
function timelineHtml(a) {
  const span = maxYear - thisYear;
  const pos = (y) => `${Math.max(0, Math.min(100, ((y - thisYear) / span) * 100)).toFixed(1)}%`;
  const paceAt = a.state === 'closing' ? a.arrival : a.reason === 'century' ? a.arrival : null;
  const paceMark = paceAt && paceAt <= maxYear
    ? `<span class="tl-mark pace-mark" style="left:${pos(paceAt)}"><i></i><b class="mono">Today’s pace · ${paceAt}</b></span>`
    : `<span class="tl-mark pace-mark off" style="left:100%"><i></i><b class="mono">Today’s pace · ${a.reason === 'century' ? `after ${maxYear}` : 'never'}</b></span>`;
  return `<div class="tl" aria-hidden="true">
    <span class="tl-line"></span>
    <span class="tl-mark now" style="left:0"><i></i><b class="mono">Now</b></span>
    <span class="tl-mark sdg" style="left:${pos(2030)}"><i></i><b class="mono">2030</b></span>
    <span class="tl-mark goal" style="left:${pos(state.target)}"><i></i><b class="mono">Everyone · ${state.target}</b></span>
    ${paceMark}
  </div>`;
}
function asksHtml(a) {
  const fu = future(a, state.target, thisYear);
  const m = measureLine(state.need, a, povertyLine());
  const rows = [];
  if (fu.perYear != null) rows.push(`<div class="ask"><strong>${esc(fmt.round(fu.perDay))}</strong><span>more ${fu.perDay < 1.5 ? 'person' : 'people'} reached every day, ${esc(fmt.round(fu.perYear))} a year, before counting population growth.</span></div>`);
  if (fu.times != null && fu.times > 1.05) rows.push(`<div class="ask"><strong>${esc(fmt.num(fu.times, 1))}×</strong><span>the pace of the last ten years.</span></div>`);
  else if (fu.beatsPace) rows.push(`<div class="ask"><strong>On pace</strong><span>Today’s pace gets there by ${fu.arrival}. The work is to keep it there, or to get there sooner.</span></div>`);
  else if (fu.pace != null && fu.pace < -0.01) rows.push('<div class="ask"><strong>Turn it around</strong><span>Today the gap is growing. The trend has to reverse before it can close.</span></div>');
  else rows.push('<div class="ask"><strong>Start moving</strong><span>Today there is no measurable movement toward everyone.</span></div>');
  rows.push(`<div class="ask small"><span class="mono mut">How you’ll know</span><span>Today ${esc(m.now)} (${a.year}). Everyone means ${esc(m.goal)}.</span></div>`);
  return rows.join('');
}

function actHtml() {
  const list = STRATEGIES[state.need] || [];
  const cards = list.map((s) => `<button class="way ${state.strategy === s.id ? 'on' : ''}" data-way="${s.id}" aria-pressed="${state.strategy === s.id}">
      <span class="mono tag">${esc(s.lever)}</span><strong>${esc(s.title)}</strong><span class="what">${esc(s.what)}</span>
      <span class="worked"><span class="mono">Where it has worked</span>${esc(s.worked)}</span></button>`).join('');
  return `${back('future', 'Preferred state')}${eyebrow(6, 'Your way in', t.needs[state.need].name)}
    <h2 tabindex="-1">What do you want to <em>do</em> about it?</h2>
    <p class="lede">Choose one way in. Each has worked somewhere. You will adapt it to ${esc(shortPlace())} when you develop the solution.</p>
    <div class="ways">${cards}
      <div class="way own ${state.strategy === 'own' ? 'on' : ''}">
        <button class="own-head" data-way="own" aria-pressed="${state.strategy === 'own'}"><span class="mono tag">Your idea</span><strong>Something else</strong><span class="what">Describe your own approach.</span></button>
        <textarea id="own" rows="3" maxlength="2000" placeholder="What I would try first is…" ${state.strategy === 'own' ? '' : 'hidden'}>${esc(state.own)}</textarea>
      </div>
    </div>
    <div class="sticky-next">${next('See your brief', `data-go="brief" ${reachable().includes('brief') ? '' : 'disabled'}`)}</div>`;
}

function briefHtml() {
  const b = currentBrief();
  return `${back('act', 'Your way in')}${eyebrow(7, 'Your brief')}
    <h2 tabindex="-1" class="brief-h">${esc(b.title)}</h2>
    <div class="brief">${b.sections.map((s) => `<section><div class="label mono"><span>${esc(s.h)}</span></div><p>${esc(s.body)}</p>${s.quote ? `<blockquote>“${esc(s.quote)}”</blockquote>` : ''}</section>`).join('')}</div>
    ${next('Develop this solution', 'data-act="develop"', 'gold big')}
    <p class="fine mut">Opens the Global Solutions Lab solution builder with these answers filled in, ready to refine with your team. Free; no account needed to begin.</p>
    <div class="row mono"><button data-act="copy">Copy brief</button><button data-act="share">Copy link</button><button data-act="restart">Start again</button></div>
    <p class="fine mut src">${esc(b.source)}</p>`;
}
function currentBrief() {
  const f = feelOf();
  const need = needById[state.need];
  const fu = future(f.a, state.target, thisYear);
  const source = t.sourceLine(data.needs[need.id]?.name || need.code, need.code);
  return { ...buildBrief({ place: placeName(), country: nameOf(state.country), needId: state.need, f, fut: fu, strategy: strategyOf(), own: state.own, witness: state.witness, line: povertyLine(), source, thisYear }), source };
}

const STEP_HTML = { place: placeHtml, problem: problemHtml, feel: feelHtml, world: worldHtml, future: futureHtml, act: actHtml, brief: briefHtml };
const STEP_AFTER = {
  feel() { if (reduced) document.querySelectorAll('.story .later').forEach((el) => { el.classList.add('shown'); if (el.classList.contains('grid100')) fillGrid(el); }); },
};

// ---------- rail ----------
function renderRail() {
  const can = reachable();
  const at = STEPS.findIndex((s) => s.id === state.step);
  $('rail').innerHTML = STEPS.map((s, i) => `<button class="mono ${i === at ? 'here' : ''} ${i < at ? 'past' : ''}" data-go="${s.id}" ${can.includes(s.id) ? '' : 'disabled'} ${i === at ? 'aria-current="step"' : ''}><span>${String(i + 1).padStart(2, '0')}</span> ${esc(s.label)}</button>`).join('<i></i>');
}

// ---------- layout ----------
function stageRect() {
  const box = $('map').getBoundingClientRect(), W = box.width, H = box.height;
  if (small.matches) return { x: 8, y: 8, w: W - 16, h: H - 16 };
  const story = $('story').getBoundingClientRect();
  const left = story.right + 24;
  return { x: left, y: 96, w: Math.max(200, W - left - 40), h: H - 96 - 70 };
}
function layout(animate) { if (geo) map.setStage(stageRect(), animate); }
new ResizeObserver(() => { map.resize(); layout(false); }).observe($('map'));
small.addEventListener('change', () => location.reload());

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-go],[data-country],[data-need],[data-way],[data-act]');
  if (!el || el.disabled || el.closest('.search')) return;
  if (el.dataset.go) return go(el.dataset.go);
  if (el.dataset.country && data) return setPlace(el.dataset.country, null);
  if (el.dataset.need) return setNeed(el.dataset.need);
  if (el.dataset.way) {
    state.strategy = el.dataset.way;
    document.querySelectorAll('.way').forEach((w) => { const on = (w.dataset.way || w.querySelector('[data-way]')?.dataset.way) === state.strategy; w.classList.toggle('on', on); });
    document.querySelectorAll('[data-way]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.way === state.strategy)));
    const own = $('own');
    if (own) { own.hidden = state.strategy !== 'own'; if (!own.hidden) own.focus(); }
    syncNext();
    writeUrl(true); renderRail();
    if (state.strategy !== 'own' && small.matches) document.querySelector('.sticky-next')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  const act = el.dataset.act;
  if (act === 'why-map') return openWhy(true);
  if (act === 'close-why') return openWhy(false);
  if (act === 'commit') return commitGoal();
  if (act === 'develop') return develop();
  if (act === 'copy') { try { await navigator.clipboard.writeText(currentBrief().text); toast('Brief copied'); } catch { toast('Copy did not work in this browser'); } return; }
  if (act === 'share') { try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch { toast(location.href); } return; }
  if (act === 'restart') { state.country = null; state.pin = null; state.need = null; state.goalSet = false; state.strategy = null; state.witness = ''; state.own = ''; persist(); go('place'); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'witness') { state.witness = e.target.value; persist(); }
  if (e.target.id === 'own') { state.own = e.target.value; persist(); syncNext(); renderRail(); }
  if (e.target.id === 'year') {
    state.target = +e.target.value;
    $('goal-y').textContent = state.target;
    const a = feelOf().a;
    $('timeline').innerHTML = timelineHtml(a);
    $('asks').innerHTML = asksHtml(a);
    writeUrl(true);
  }
});
function syncNext() {
  const btn = document.querySelector('.story [data-go="brief"]');
  if (btn) btn.disabled = !reachable().includes('brief');
}

async function commitGoal() {
  const mine = token;
  state.goalSet = true;
  writeUrl(true); renderRail();
  const c = document.querySelector('.commit');
  c.innerHTML = '';
  $('year').disabled = true;
  $('commit-note').textContent = '';
  await map.lights(0, 3000);
  if (mine !== token) return;
  $('year').disabled = false;
  c.innerHTML = next('Choose your way in', 'data-go="act"');
  $('commit-note').textContent = 'This is the preferred state: everyone.';
  c.querySelector('button').focus({ preventScroll: true });
}

// ---------- why this map ----------
function whyHtml() {
  const pairs = [
    ['True sizes', 'The globe is projected onto an icosahedron, twenty triangles, and then unfolded. Each triangle is barely distorted, so land keeps its real size and shape. Africa is as large as it really is, and Greenland is not inflated the way it is on the familiar Mercator map.'],
    ['One island, one ocean', 'Unfolded this way, the continents form a single island in a single ocean. No continent is cut in two, and there is no top, centre or edge that ranks one place above another.'],
    ['Made for the World Game', 'Fuller built his World Game around this map, starting in the 1960s: see the whole planet’s needs and resources at once, and work out how to make the world work for 100% of humanity. This page asks the same question of one place.'],
    ['How the lights work', 'Each dot covers the same area of land. When you choose a need, a country’s lights go out in proportion to the share of its people who lack it, and come back on when you set the goal.'],
  ];
  return `<div class="about-card">
    <button class="close mono" data-act="close-why" aria-label="Close">Close ✕</button>
    <div class="eyebrow mono"><span>The map</span></div>
    <h2 id="about-h">Why <em>this</em> map.</h2>
    <p>Buckminster Fuller first published this projection in Life magazine on 1 March 1943. In 1954, with Shoji Sadao, he finished the version drawn here, the Dymaxion Airocean World.</p>
    <dl>${pairs.map(([k, v]) => `<div><dt class="mono">${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <p><a class="out" href="https://www.bfi.org/dymaxion-map/" target="_blank" rel="noopener">The Buckminster Fuller Institute on the Dymaxion map ↗</a></p>
    <p class="fine mut">The Fuller Projection Map design is a trademark of the Buckminster Fuller Institute.</p>
  </div>`;
}
let whyFrom = null;
function openWhy(open) {
  const el = $('about');
  if (open) { whyFrom = document.activeElement; el.innerHTML = whyHtml(); el.hidden = false; el.querySelector('.close').focus(); }
  else { el.hidden = true; el.innerHTML = ''; whyFrom?.focus?.(); }
}
$('about').addEventListener('click', (e) => { if (e.target.id === 'about') openWhy(false); });

function develop() {
  const b = currentBrief();
  const payload = JSON.stringify({ version: 1, at: Date.now(), from: 'everyone', title: b.title, answers: b.answers });
  try { localStorage.setItem(STARTER_HANDOFF, payload); } catch { try { sessionStorage.setItem(STARTER_HANDOFF, payload); } catch { /* the starter will open empty */ } }
  location.href = `/start-a-solution?from=everyone&place=${encodeURIComponent(nameOf(state.country))}&need=${state.need}`;
}

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('about').hidden) return openWhy(false);
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range';
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/' && state.step === 'place') { e.preventDefault(); document.querySelector('#search input')?.focus(); }
});

// ---------- search ----------
function suggestions(q) {
  const k = norm(q);
  if (!k) return [];
  const out = [];
  for (const p of places) {
    let rank = 9;
    for (const name of p.names) {
      if (name === k) rank = Math.min(rank, 0);
      else if (name.startsWith(k)) rank = Math.min(rank, 1);
      else if (name.split(/[\s-]/).some((w) => w.startsWith(k))) rank = Math.min(rank, 3);
      else if (k.length > 2 && name.includes(k)) rank = Math.min(rank, 5);
    }
    if (p.capital && p.capital.startsWith(k) && rank > 2) out.push({ rank: 2, id: p.c.id, label: p.c.capital, hint: `capital of ${p.c.name}`, spot: { lat: null, lon: null, label: p.c.capital, capital: true } });
    else if (rank < 9) out.push({ rank, id: p.c.id, label: p.c.name, hint: p.c.id });
  }
  return out.sort((x, y) => x.rank - y.rank || x.label.localeCompare(y.label)).slice(0, 6);
}
let lookup = null;
async function cities(q, signal) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const seen = new Set();
  return ((await res.json()).results || []).map((r) => {
    const c = geo?.countries.find((x) => x.a2 === r.country_code);
    if (!c || seen.has(`${r.name}|${c.id}`)) return null;
    seen.add(`${r.name}|${c.id}`);
    return { id: c.id, label: r.name, hint: [r.admin1, c.name].filter(Boolean).join(' · '), spot: { lat: r.latitude, lon: r.longitude, label: r.name } };
  }).filter(Boolean).slice(0, 4);
}
function mountSearch(host) {
  if (!host) return;
  host.innerHTML = `<div class="search" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-owns="sg">
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="6.3" cy="6.3" r="4.8"/><path d="m10 10 4 4"/></svg>
    <input type="text" inputmode="search" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" aria-autocomplete="list" aria-controls="sg" aria-label="Search a country or city" placeholder="A country or a city">
    <button class="locate mono" data-locate aria-label="Use my location"><svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="6.5" cy="6.5" r="3"/><path d="M6.5 0v3M6.5 10v3M0 6.5h3M10 6.5h3"/></svg><span>Near me</span></button>
    <ul class="suggest" id="sg" role="listbox" hidden></ul>
  </div>`;
  const box = host.firstElementChild, input = box.querySelector('input'), list = box.querySelector('ul');
  let items = [], active = 0, typed = '';
  const paint = () => {
    list.hidden = !typed.trim();
    box.setAttribute('aria-expanded', String(!list.hidden));
    list.innerHTML = items.length
      ? items.map((s, i) => `<li role="option" data-i="${i}" aria-selected="${i === active}"><span>${esc(s.label)}</span><span class="mono">${esc(s.hint)}</span></li>`).join('')
      : `<li class="none">${geo ? 'No country or city by that name' : 'Loading the world…'}</li>`;
  };
  const choose = async (s) => {
    if (!s || !data) return;
    list.hidden = true; typed = ''; input.blur();
    let pin = null;
    await xyP;
    const c = byId[s.id];
    const spot = s.spot?.capital ? { lat: c.lat, lon: c.lon, label: s.spot.label, guess: true } : s.spot;
    if (spot && !spot.guess) { const d = map.nearestDot(spot.lon, spot.lat, c.i); if (d) pin = { ...spot, x: d.x, y: d.y }; }
    if (spot?.guess) {
      // A capital picked from the country list: look up its real position.
      const found = await cities(spot.label, undefined).catch(() => []);
      const hit = found.find((f) => f.id === s.id);
      if (hit) { const d = map.nearestDot(hit.spot.lon, hit.spot.lat, c.i); if (d) pin = { ...hit.spot, x: d.x, y: d.y }; }
      // The geocoder is unreachable: keep the city's name, without a pin on the map.
      if (!pin) pin = { label: spot.label, lat: null, lon: null, x: null, y: null };
    }
    setPlace(s.id, pin);
  };
  input.addEventListener('input', () => {
    typed = input.value; active = 0;
    items = geo ? suggestions(typed) : []; paint();
    lookup?.abort();
    const q = typed.trim();
    if (!geo || q.length < 3 || items.some((s) => s.rank === 0)) return;
    const mine = (lookup = new AbortController());
    setTimeout(() => {
      if (mine.signal.aborted) return;
      cities(q, mine.signal).then((found) => {
        if (mine.signal.aborted || input.value !== typed) return;
        const have = new Set(items.map((s) => `${norm(s.label)}|${s.id}`));
        items = [...items, ...found.filter((f) => !have.has(`${norm(f.label)}|${f.id}`))].slice(0, 7); paint();
      }).catch(() => {});
    }, 260);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; paint(); } }
    else if (e.key === 'Enter') { e.preventDefault(); choose(items[active]); }
    else if (e.key === 'Escape') { list.hidden = true; input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 160));
  list.addEventListener('pointerdown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); choose(items[+li.dataset.i]); } });
  box.querySelector('[data-locate]').addEventListener('click', locate);
}
function locate() {
  if (!navigator.geolocation) return toast('Location is not available here. Search for your place instead.');
  toast('Finding you…');
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    await xyP; await dataP;
    const d = map.nearestDot(coords.longitude, coords.latitude);
    if (!d || d.degrees > 2.5) return toast('That spot is not on land we have data for.');
    toast('');
    setPlace(geo.countries[d.owner - 1].id, { lat: coords.latitude, lon: coords.longitude, x: d.x, y: d.y, label: 'You are here' });
  }, () => toast('Location is switched off for this page. Search for your place instead.'), { timeout: 12000, maximumAge: 600000 });
}

// ---------- small things ----------
function placePin() {
  const el = $('pin'), p = state.pin;
  if (!p || p.x == null || map.mode !== 'map' || state.step === 'place' || state.step === 'world') { el.hidden = true; return; }
  const [x, y] = map.toScreen(p.x, p.y);
  el.hidden = false;
  el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  el.firstElementChild.textContent = p.label;
}
const tip = $('tip');
function hover(who, x, y) {
  if (!who || !geo || !data) return tip.classList.remove('on');
  const c = geo.countries[who - 1];
  let sub = '';
  if (state.need && state.step === 'world') {
    const a = assess(data, state.need, c.id, thisYear);
    const need = needById[state.need];
    sub = a.state === 'met' ? 'Met for everyone' : a.state === 'none' ? 'Not measured' : need.kind === 'rate' ? `${fmt.num(a.value, 0)} per 1,000 children die before five` : `${fmt.pct(shareLacking(need, a.value) * 100)} without it`;
  } else if (pickable()) sub = 'Choose this place';
  tip.innerHTML = `<b>${esc(c.name)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
  const w = tip.offsetWidth + 30;
  tip.style.left = `${Math.min(x, innerWidth - w)}px`; tip.style.top = `${y}px`;
  tip.classList.add('on');
}
let toastTimer = 0;
function toast(message, sticky) {
  const el = $('toast');
  clearTimeout(toastTimer);
  el.textContent = message;
  el.classList.toggle('on', !!message);
  if (message && !sticky) toastTimer = setTimeout(() => el.classList.remove('on'), 3600);
}
