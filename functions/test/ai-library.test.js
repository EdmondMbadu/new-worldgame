// Tests for the Solutions Library retrieval and citations used by the AI assistants.
//   npm run test:ai-library
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const L = require('../lib/ai-library');

const FILE = path.join(__dirname, '..', 'data', 'ai-library.json');
const ix = L.libraryIndex(FILE);
const ask = (q, opts) => L.retrieveLibrary([{ text: q, weight: 1 }], opts, ix);

// Questions people ask, and an entry a good answer should be able to draw on.
// Each expectation is a pattern that at least one offered entry's title must match.
const ON_TOPIC = [
  ['How can a rural village get clean drinking water?', /water/i],
  ['How can my city waste less food?', /food (waste|loss)|compost/i],
  ['How can rural schools get online?', /school|classroom|elimu/i],
  ['Could solar power run a clinic?', /clinic|solar suitcase|electri/i],
  ['clean cooking options for families in Kenya', /cook/i],
  ['what are the best ways to cut methane emissions', /methane/i],
  ['microfinance for market women in Kinshasa', /microfinance/i],
  ['how to reduce plastic waste in a coastal town', /plastic|recycl/i],
  ['keeping vaccines cold without electricity', /cold|isobar|fridge|refrigerat/i],
  ['youth unemployment programs', /youth|unemployment/i],
  ['early warning systems for floods', /early warning|flood/i],
  ['How can we make housing affordable in informal settlements?', /slum|informal|hous/i],
  ['What does Drawdown say about nuclear power?', /nuclear/i],
  ['Is geothermal energy worth it?', /geothermal/i],
  ['ideas to reduce deforestation in the Congo basin', /deforestation|forest/i],
  ['low cost prosthetic legs', /prosthe|limb/i],
  ['menstrual hygiene for schoolgirls', /menstrua|pad|cup|period/i],
  ['how can the ocean help fight climate change', /ocean|seaweed|marine|coastal/i],
  ['malaria prevention', /malaria/i],
  ['air pollution in Delhi', /air|smog|kiln/i],
  ['water for refugees in camps', /refugee|water/i],
  ['electric buses for african cities', /transit|bus|transport|mobility/i],
  ['agroforestry coffee', /coffee|agroforest/i],
  ['reduce food loss after harvest', /harvest|food loss/i],
  ['carbon markets for forests', /carbon market|forest/i],
  ['teach children about climate change', /educat|school|children/i],
  ['solar irrigation pumps for smallholder farmers in Senegal', /pump|irrigat/i],
  ['bottle lights for homes without electricity', /liter of light|light|lamp/i],
  ['composting toilets', /toilet|sanitation|compost/i],
  ['wind turbines for villages', /wind/i],
  ['informal waste pickers', /waste|picker|recycl/i],
  ['digital public infrastructure', /digital/i],
  ['protect mangroves', /mangrove|coastal|wetland/i],
  ['regenerative agriculture and soil health', /regenerative|soil/i],
  ['green hydrogen for industry', /hydrogen|industr/i],
  ['electric cars', /electric (car|vehicle)|ev/i],
  ['rainwater harvesting', /rainwater|water/i],
  ['how do I help farmers adapt to drought', /drought|farm|water|irrigat/i],
  ['Comment amener l’électricité solaire dans un village ?', /grid|solar|electri|smart village/i],
  ['¿Cómo reducir los residuos plásticos en mi ciudad?', /plastic|waste|recycl/i],
];

// Questions the library has nothing to add to: offer nothing.
const OFF_TOPIC = [
  'hello bucky', 'hi', 'thanks!', 'what is 2+2', 'write me a poem about my cat', 'tell me about yourself',
  'What should I name my project?', 'Summarize the French revolution', 'How do I write a good problem statement?',
  'can you make it shorter', 'translate this into French', 'who are you?', 'What time is it in Tokyo?',
  'Explain your last answer again', 'ok', 'Bonjour, comment ça va ?',
];

test('the corpus covers every collection on the site', () => {
  const count = {};
  for (const d of ix.corpus.docs) count[d.c] = (count[d.c] || 0) + 1;
  assert.equal(count.e4c, 1215);
  assert.equal(count.drawdown, 103);
  assert.equal(count.granary, 256);
  assert.equal(count.undp, 357);
  assert.ok(count.gsl >= 83 * 2, 'GSL reports are split into passages');
  assert.ok(count.libraries >= 10);
  for (const d of ix.corpus.docs) {
    assert.match(d.u, /^https:\/\//, d.id);
    assert.ok(d.t && d.x && d.m, d.id);
  }
});

test('on-topic questions find a fitting entry', () => {
  const misses = [];
  for (const [q, want] of ON_TOPIC) {
    const hits = ask(q);
    if (!hits.some((h) => want.test(`${h.doc.t} ${h.doc.s || ''}`))) misses.push(`${q} → ${hits.map((h) => h.doc.t).join(' | ') || '(none)'}`);
  }
  // A lexical retriever will miss a few phrasings; more than this is a regression.
  assert.ok(misses.length <= 2, `missed:\n${misses.join('\n')}`);
});

test('chit-chat and off-topic requests offer nothing', () => {
  for (const q of OFF_TOPIC) assert.deepEqual(ask(q).map((h) => h.doc.t), [], q);
});

test('offers a few entries, spread across collections and reports', () => {
  for (const [q] of ON_TOPIC) {
    const hits = ask(q);
    assert.ok(hits.length <= 5);
    const byC = {};
    const byG = {};
    for (const h of hits) {
      byC[h.doc.c] = (byC[h.doc.c] || 0) + 1;
      byG[h.doc.g || h.doc.id] = (byG[h.doc.g || h.doc.id] || 0) + 1;
    }
    assert.ok(Object.values(byC).every((n) => n <= 2), q);
    assert.ok(Object.values(byG).every((n) => n <= 1), q);
    hits.forEach((h, i) => assert.equal(h.n, i + 1));
  }
  assert.equal(ask('clean cooking in Kenya', { limit: 2 }).length <= 2, true);
  assert.deepEqual(ask('clean cooking in Kenya', { limit: 0 }), []);
});

test('context and earlier turns steer a vague follow-up', () => {
  const vague = 'what else could we try?';
  assert.deepEqual(ask(vague), []);
  const hits = L.retrieveLibrary([
    { text: vague, weight: 1 },
    { text: 'Solar irrigation for smallholder farmers in Senegal', weight: 0.5 },
  ], {}, ix);
  assert.ok(hits.some((h) => /pump|irrigat|solar/i.test(h.doc.t)), hits.map((h) => h.doc.t).join(' | '));
});

test('a long solution text finds related entries', () => {
  const solution = `Strategy: install solar-powered water pumps and drip irrigation for women farmers' cooperatives in northern Ghana,
  financed by a pay-as-you-go model through mobile money. Problem: erratic rainfall and drought reduce harvests, and diesel pumps are expensive.
  Preferred state: every cooperative irrigates year round with clean energy, incomes rise and food security improves.`.repeat(3);
  const hits = L.retrieveLibrary([{ text: solution, weight: 1 }], { limit: 4 }, ix);
  assert.ok(hits.length >= 2);
  assert.ok(hits.some((h) => /pump|irrigat|solar|drip|crop/i.test(h.doc.t)), hits.map((h) => h.doc.t).join(' | '));
});

test('retrieval is fast', () => {
  const t = process.hrtime.bigint();
  let n = 0;
  for (let k = 0; k < 5; k++) for (const [q] of ON_TOPIC) { ask(q); n++; }
  const ms = Number(process.hrtime.bigint() - t) / 1e6 / n;
  assert.ok(ms < 10, `${ms.toFixed(2)} ms per question`);
});

test('the block lists entries with tags, collection and summary', () => {
  const hits = ask('clean cooking options for families in Kenya');
  const block = L.libraryBlock(hits, ix);
  assert.match(block, /^SOLUTIONS LIBRARY ENTRIES/);
  hits.forEach((h) => assert.ok(block.includes(`[L${h.n}] ${h.doc.t}`)));
  assert.ok(!/https?:\/\//.test(block), 'links are not given to the model');
  assert.equal(L.libraryBlock([], ix), '');
});

test('citations are checked, renumbered in reading order and linked', () => {
  const hits = ask('clean cooking options for families in Kenya');
  assert.ok(hits.length >= 3);
  const answer = `Start with stoves [L3]. Then fuels [L1, L2] and again [L3]. Made up [L9]. Odd spacing [ l2 ] .`;
  const { text, sources } = L.resolveLibraryCitations(answer, hits, ix);
  assert.equal(text, 'Start with stoves [L1]. Then fuels [L2][L3] and again [L1]. Made up. Odd spacing [L3].');
  assert.deepEqual(sources.map((s) => s.n), [1, 2, 3]);
  assert.equal(sources[0].id, hits[2].doc.id);
  assert.equal(sources[1].id, hits[0].doc.id);
  for (const s of sources) {
    assert.match(s.url, /^https:\/\/globalsolutionlab\.com\/solutions\//);
    assert.ok(s.collectionName && s.title);
  }
});

test('a reply without tags is left alone', () => {
  const hits = ask('clean cooking options for families in Kenya');
  const answer = 'Line one.\n\n- **Bold** point [1]\n- Link [here](https://example.org)';
  const { text, sources } = L.resolveLibraryCitations(answer, hits, ix);
  assert.equal(text, answer);
  assert.deepEqual(sources, []);
  assert.deepEqual(L.resolveLibraryCitations('Uses [L1] tag', [], ix).sources, []);
  assert.equal(L.resolveLibraryCitations('Uses [L1] tag.', [], ix).text, 'Uses tag.');
});

test('footnotes for screens without library chips', () => {
  const hits = ask('clean cooking options for families in Kenya');
  const { text, sources } = L.resolveLibraryCitations('Try stoves [L2] and fuels [L1].', hits, ix);
  const md = L.libraryFootnotes(text, sources, 'markdown');
  assert.ok(md.startsWith('Try stoves [1] and fuels [2].'));
  assert.ok(md.includes('**From the Solutions Library**'));
  assert.ok(md.includes(`1. [${sources[0].section ? `${sources[0].title} — ${sources[0].section}` : sources[0].title}](${sources[0].url})`));
  const plain = L.libraryFootnotes(text, sources, 'plain');
  assert.ok(plain.includes(`[2] `) && plain.includes(`: ${sources[1].url}`));
  assert.equal(L.libraryFootnotes('No tags.', [], 'plain'), 'No tags.');
  assert.equal(L.stripLibraryMarks(md), 'Try stoves [1] and fuels [2].');
  assert.equal(L.stripLibraryMarks('A [L1] b [L2].'), 'A b.');
});

test('the tokenizer folds accents, bridges languages and stems consistently', () => {
  assert.deepEqual(L.terms('Électricité solaire'), L.terms('electricity solar'));
  assert.equal(L.stem('preventions'), L.stem('prevention'));
  assert.equal(L.stem('farmers'), L.stem('farmer'));
  assert.deepEqual(L.terms('Hello Bucky, thanks!'), []);
});
