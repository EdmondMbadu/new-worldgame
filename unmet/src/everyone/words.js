// Every word on the Everyone page that is not already in ../i18n.js.
// English only for now; the need names and statistics come from Unmet's
// English table so the two pages always describe a need the same way.
import { LANGS, statLine, lackParts } from '../i18n.js';
import { people as fmtPeople, number, percent } from '../model.js';
import { needById, SDG_YEAR } from '../needs.js';
import { BASE_WORDS } from './story.js';

export const t = LANGS.en;

export const STEPS = [
  { id: 'place', label: 'Place' },
  { id: 'problem', label: 'Problem' },
  { id: 'feel', label: 'Feel it' },
  { id: 'world', label: 'The world' },
  { id: 'future', label: 'Preferred state' },
  { id: 'act', label: 'Way in' },
  { id: 'brief', label: 'Brief' },
];

/** What living without each need means, in plain words. No figures on purpose. */
export const MEANING = {
  electricity: ['No light after dark to study, cook or work.', 'No refrigeration for food, or for vaccines at the local clinic.', 'No power for the tools of a small business: a phone, a pump, a sewing machine, a mill.'],
  cooking: ['Meals cooked over wood, charcoal or kerosene, often indoors.', 'Smoke filling the room where children sleep and play.', 'Hours every week spent gathering fuel, or money spent buying it.'],
  water: ['Water carried from a distance, most often by women and girls.', 'Water from an unprotected source that can carry disease.', 'Time lost every day that could go to school or work.'],
  sanitation: ['No safe toilet: open ground, a bucket or a shared pit.', 'Waste that reaches water and food, and spreads disease.', 'No privacy and no safety, especially for women and girls at night.'],
  food: ['Not enough to eat, day after day.', 'Children who do not grow as they should, in body and in mind.', 'Families choosing between food, school fees and medicine.'],
  poverty: (line) => [`Less than $${line} a day for everything: food, rent, school, medicine.`, 'One illness or one bad harvest away from losing what little there is.', 'No margin to plan, save or invest in a way out.'],
  survival: ['Children dying of causes the world knows how to prevent: diarrhoea, pneumonia, malaria, complications at birth.', 'Parents who bury a child before the child’s fifth birthday.'],
  birth: ['Babies delivered without a trained midwife, nurse or doctor.', 'No one in the room who can stop a haemorrhage or help a baby who is not breathing.'],
  vaccines: ['Children left unprotected against diphtheria, tetanus and whooping cough.', 'Outbreaks that start where coverage is lowest.', 'A sign that the health system is not reaching these families at all.'],
  school: ['Children of primary-school age who are not in school.', 'Reading, writing and arithmetic learned late, or never.'],
  internet: ['No access to information, prices, jobs or public services online.', 'No way to learn, sell or be paid online.', 'Falling further behind as more of life moves online.'],
  account: ['Savings kept as cash at home, where they can be lost or stolen.', 'No safe way to receive wages, transfers or money from family abroad.', 'No credit history, so no loan to grow a business.'],
};
export const meaning = (needId, line) => (typeof MEANING[needId] === 'function' ? MEANING[needId](line) : MEANING[needId]);

/** Prompts for the visitor's own words. */
export const WITNESS = {
  electricity: 'After dark, our street… The clinic nearby… People charge their phones at…',
  cooking: 'In our neighbourhood people cook with… The smoke… Charcoal costs…',
  water: 'We get our water from… It takes… When it runs out…',
  sanitation: 'Most families here use… At night… When it rains…',
  food: 'In the market, prices… Families I know… The children…',
  poverty: 'People here earn by… When someone falls ill… The market women…',
  survival: 'When a child is sick here, the family… The nearest clinic is…',
  birth: 'Women here give birth… The nearest maternity is… When something goes wrong…',
  vaccines: 'The nearest place to get a child vaccinated is… Parents say…',
  school: 'Children who are not in school are… The nearest school… Fees…',
  internet: 'People here get online by… Data costs… Without it, people…',
  account: 'People here keep their money… To send money they… Savings groups…',
};

/** "people", "births"… for a need. */
export const baseOf = (needId, count = 2) => BASE_WORDS[needById[needId].base][count === 1 ? 'one' : 'many'];

/** The headline of a need in a country: the head-count where there is one, else the rate. */
export function headline(needId, a, line, place) {
  const need = needById[needId];
  const lack = lackParts(t, 'en', need, a, line);
  if (lack) return { big: fmtPeople(a.people), unit: 'people', rest: `${place ? `in ${place} ` : ''}${lack[1]}` };
  return { big: null, unit: null, rest: cap(statLine(t, 'en', need, a, line)) };
}

/** "lack a basic toilet", "miss the basic DTP vaccine"… what the share lacks, as a verb phrase. */
export function lackVerb(needId, line) {
  const w = t.needs[needId];
  if (w.lack) return typeof w.lack === 'function' ? w.lack(line) : w.lack;
  return { survival: 'die before age five', birth: 'happen without a skilled attendant', vaccines: 'miss the basic DTP vaccine', school: 'are out of school', account: 'have no bank or mobile-money account' }[needId];
}

/** "78 of every 100 people". */
export function perLine(f, place) {
  if (f.perCount == null) return '';
  const who = f.need.id === 'survival' ? 'children born' : baseOf(f.need.id);
  if (f.need.id === 'survival') return `${f.perCount} of every ${f.per.toLocaleString('en-US')} ${who} in ${place} die before they turn five.`;
  return `That is ${f.perCount} of every ${f.per} ${who} in ${place}.`;
}

/** The pace, said plainly. */
export function paceLine(a, thisYear) {
  switch (a.reason) {
    case 'closing': return a.due ? ['At today’s pace, it should be reached about now.', 'The next reading will tell.'] : [`At today’s pace, everyone has it in ${a.arrival}.`, `A child born today would be ${a.arrival - thisYear}. ${a.arrival <= SDG_YEAR ? `That is before the ${SDG_YEAR} deadline the world set itself.` : `That is ${a.arrival - SDG_YEAR} years after the ${SDG_YEAR} deadline the world set itself.`}`];
    case 'century': return [`At today’s pace, not before ${a.arrival > 2300 ? 'the 2300s' : a.arrival}.`, 'Almost no one alive today would see it.'];
    case 'backwards': return ['It is going backwards.', 'Over the last ten years of readings, the share without it has grown.'];
    case 'flat': return ['It is not moving.', 'Ten years of readings show no progress toward everyone.'];
    case 'few': return ['Nobody can say when.', 'There are too few recent readings to see a pace.'];
    default: return ['', ''];
  }
}

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** "Electricity" -> "electricity"; keeps "Out of extreme poverty" reading naturally in a sentence. */
export const needPhrase = {
  electricity: 'has electricity',
  cooking: 'cooks with clean fuel',
  water: 'has basic drinking water',
  sanitation: 'has a basic toilet',
  food: 'gets enough to eat',
  poverty: 'lives above the extreme poverty line',
  survival: 'child survives to age five',
  birth: 'birth has a skilled attendant',
  vaccines: 'infant gets the basic vaccines',
  school: 'primary-age child is in school',
  internet: 'can get online',
  account: 'adult has a bank or mobile-money account',
};
/** "Everyone in Kinshasa has electricity" / "Every child in Kinshasa survives to age five". */
export function goalSentence(needId, place) {
  const p = needPhrase[needId];
  const every = { survival: 'Every', birth: 'Every', vaccines: 'Every', school: 'Every', account: 'Every' }[needId];
  if (every) return `${every} ${p.replace(/ (survives|has|gets|is) /, (m) => ` in ${place}${m}`)}`;
  return `Everyone in ${place} ${p}`;
}

/** The indicator, in words, with its current reading. */
export function measureLine(needId, a, line) {
  const need = needById[needId];
  return { now: statLine(t, 'en', need, a, line), goal: t.goalText(need) };
}

export const fmt = {
  people: (n) => fmtPeople(n),
  num: (v, d = 1) => number(v, 'en', d),
  pct: (v) => percent(v, 'en'),
  /** 9,412 / 1.2 million — for "every day" figures. */
  round: (n) => (n >= 1e6 ? fmtPeople(n) : n >= 1000 ? Math.round(n / 100) * 100 >= 10000 ? (Math.round(n / 1000) * 1000).toLocaleString('en-US') : (Math.round(n / 100) * 100).toLocaleString('en-US') : Math.max(1, Math.round(n)).toLocaleString('en-US')),
};
