import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landingGroups } from '../scripts/build.mjs';
import { NEEDS } from '../src/needs.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('map highlights cover Unmet topics with translated, projected country links', () => {
  const pins = landingGroups(json('../data/unmet.json')).flat();
  assert.deepEqual(new Set(pins.map(pin => pin.need)), new Set(NEEDS.map(need => need.id)));
  assert.equal(new Set(pins.map(pin => pin.country)).size, pins.length);
  for (const lang of ['en', 'fr']) {
    const labels = json(`../../src/assets/i18n/${lang}.json`).landingHome.atlas;
    for (const { country, need, x, y } of pins) {
      assert.ok(labels[country] && labels[need], `${country} · ${need} (${lang})`);
      assert.ok(x > 0 && x < 100 && y > 0 && y < 100);
    }
  }
});

test('a data refresh drops missing, stale and met highlights and removes empty groups', () => {
  const water = { y0: 2024, y1: 2024, v: { PER: [90], IDN: [100] } };
  const data = { series: { water }, pop: { v: {} } };
  assert.deepEqual(landingGroups(data).map(group => group.map(pin => pin.country)), [['PER']]);
  water.y1 = 2035;
  assert.deepEqual(landingGroups(data), []);
});
