// Everyone: the reasoning in src/everyone/story.js and brief.js, run against
// the committed data snapshot (or the sample, if there is no snapshot yet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ranked, feel, darkness, future, shareLacking } from '../src/everyone/story.js';
import { buildBrief } from '../src/everyone/brief.js';
import { STRATEGIES } from '../src/everyone/strategies.js';
import { MEANING, WITNESS, goalSentence } from '../src/everyone/words.js';
import { NEEDS, needById } from '../src/needs.js';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const data = JSON.parse(readFileSync(existsSync(at('data/unmet.json')) ? at('data/unmet.json') : at('data/sample.json'), 'utf8'));
const YEAR = 2026;
const someCountry = () => Object.keys(data.countries).find((id) => ranked(data, id, YEAR).open.length >= 3);

test('every need has copy and at least four strategies, each with a precedent', () => {
  for (const n of NEEDS) {
    assert.ok(MEANING[n.id], `meaning for ${n.id}`);
    assert.ok(WITNESS[n.id], `prompt for ${n.id}`);
    assert.ok(STRATEGIES[n.id]?.length >= 4, `strategies for ${n.id}`);
    for (const s of STRATEGIES[n.id]) assert.ok(s.id && s.title && s.what && s.worked && s.lever, `${n.id}/${s.id}`);
    assert.equal(new Set(STRATEGIES[n.id].map((s) => s.id)).size, STRATEGIES[n.id].length, `unique ids for ${n.id}`);
  }
});

test('share lacking reads each kind of indicator the right way round', () => {
  assert.equal(shareLacking(needById.electricity, 22.5), 0.775);
  assert.equal(shareLacking(needById.poverty, 40), 0.4);
  assert.equal(shareLacking(needById.survival, 90), 0.09);
  assert.equal(shareLacking(needById.water, null), null);
});

test('ranked lists only unmet, measured needs, worst first', () => {
  const id = someCountry();
  const r = ranked(data, id, YEAR);
  assert.ok(r.open.every((a) => a.state === 'closing' || a.state === 'stuck'));
  for (let i = 1; i < r.open.length; i++) assert.ok(r.open[i - 1].score >= r.open[i].score);
});

test('feel: the head-count matches the share and the then/now delta adds up', () => {
  const id = someCountry();
  const need = ranked(data, id, YEAR).open.find((a) => a.people != null).need;
  const f = feel(data, need, id, YEAR);
  assert.ok(f.perCount >= 0 && f.perCount <= 100);
  if (f.then) assert.equal(f.then.delta, f.a.people - f.then.people);
  assert.ok(f.countries > 0);
});

test('darkness: one value per country, met countries fully lit', () => {
  const ids = [null, ...Object.keys(data.countries)];
  const d = darkness(data, 'electricity', ids, YEAR);
  assert.equal(d.length, ids.length);
  assert.equal(d[0], null);
  assert.ok(d.every((v) => v === null || (v >= 0 && v <= 1)));
});

test('future: the yearly pace needed closes the gap by the target', () => {
  const id = someCountry();
  const a = ranked(data, id, YEAR).open[0];
  const fu = future(a, 2040, YEAR);
  assert.ok(Math.abs(fu.needed * fu.years - fu.remaining) < 1e-9);
  if (fu.perYear != null) assert.ok(Math.abs(fu.perYear * (2040 - YEAR) - a.people) < 1);
  if (fu.times != null) assert.ok(Math.abs(fu.times * a.pace - fu.needed) < 1e-9);
});

test('brief: maps onto real starter fields and cites its source', () => {
  const id = someCountry();
  const a = ranked(data, id, YEAR).open[0];
  const f = feel(data, a.need, id, YEAR);
  f.peers = f.peers.map((p) => ({ ...p, name: p.id, toLabel: '1', fromLabel: '0' }));
  const b = buildBrief({ place: 'Town, Land', country: 'Land', needId: a.need, f, fut: future(a, 2040, YEAR), strategy: STRATEGIES[a.need][0], own: '', witness: 'What I see.', line: '3.00', source: 'SRC', thisYear: YEAR });
  const starter = readFileSync(at('../src/app/community-starter/starter-model.ts'), 'utf8');
  for (const key of Object.keys(b.answers)) assert.ok(starter.includes(`id: '${key}'`), `starter has field ${key}`);
  assert.equal(b.answers.symptoms, 'What I see.');
  assert.ok(b.answers.scope.includes('SRC'));
  assert.ok(b.answers.context.includes('not publish them by city'));
  assert.match(b.title, /by 2040\.$/);
});

test('goal sentences read naturally for every need', () => {
  for (const n of NEEDS) {
    const s = goalSentence(n.id, 'Kinshasa');
    assert.ok(s.includes('Kinshasa'), s);
    assert.ok(/^Every(one)? /.test(s), s);
  }
});
