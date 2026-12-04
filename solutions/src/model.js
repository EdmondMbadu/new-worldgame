// Shared by the build (which prerenders every page) and the browser scripts.

export const BASE = '/solutions';

/** The Global Solutions Database's own "General Area" list, with a colour and a line for each. */
export const AREAS = {
  Climate: { hue: 'climate', blurb: 'Cutting emissions and living well with a changing climate.' },
  Economy: { hue: 'economy', blurb: 'Markets, money and work that serve people and the planet.' },
  Education: { hue: 'education', blurb: 'Learning for everyone, everywhere, for life.' },
  Energy: { hue: 'energy', blurb: 'Clean, affordable power for every home, school and clinic.' },
  Environment: { hue: 'environment', blurb: 'Restoring the living systems everything depends on.' },
  Food: { hue: 'food', blurb: 'Growing, keeping and sharing enough good food.' },
  Governance: { hue: 'governance', blurb: 'Better ways to decide, coordinate and see the whole.' },
  Health: { hue: 'health', blurb: 'Care, prevention and well-being for all.' },
  'Human Rights': { hue: 'rights', blurb: 'Dignity, safety and freedom for every person.' },
  Poverty: { hue: 'poverty', blurb: 'Income, credit and opportunity for the poorest.' },
  Shelter: { hue: 'shelter', blurb: 'Decent places to live and cities that work.' },
  Transportation: { hue: 'transport', blurb: 'Moving people with less energy and less harm.' },
  Water: { hue: 'water', blurb: 'Safe water and sanitation for everyone.' },
};

export const areaSlug = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-');

/** UN Sustainable Development Goals: short names and official colours. */
export const SDGS = {
  1: ['No poverty', '#E5243B'],
  2: ['Zero hunger', '#DDA63A'],
  3: ['Good health and well-being', '#4C9F38'],
  4: ['Quality education', '#C5192D'],
  5: ['Gender equality', '#FF3A21'],
  6: ['Clean water and sanitation', '#26BDE2'],
  7: ['Affordable and clean energy', '#FCC30B'],
  8: ['Decent work and economic growth', '#A21942'],
  9: ['Industry, innovation and infrastructure', '#FD6925'],
  10: ['Reduced inequalities', '#DD1367'],
  11: ['Sustainable cities and communities', '#FD9D24'],
  12: ['Responsible consumption and production', '#BF8B2E'],
  13: ['Climate action', '#3F7E44'],
  14: ['Life below water', '#0A97D9'],
  15: ['Life on land', '#56C02B'],
  16: ['Peace, justice and strong institutions', '#00689D'],
  17: ['Partnerships for the goals', '#19486A'],
};

/** The design science path every Global Solutions Lab report follows, more or less. */
export const METHOD = [
  { kind: 'problem', label: 'Problem', long: 'Problem & present state' },
  { kind: 'preferred', label: 'Preferred state', long: 'Preferred state' },
  { kind: 'strategy', label: 'Strategy', long: 'Strategy' },
  { kind: 'cost', label: 'Resources & cost', long: 'Resources & cost' },
  { kind: 'implementation', label: 'Implementation', long: 'Implementation' },
  { kind: 'impact', label: 'Impact', long: 'Impact' },
];

/**
 * Lower-case, accent-free text for matching. It keeps the string's length, so
 * a match found in folded text can be cut from the original at the same place.
 */
export const fold = (s) => String(s || '').toLowerCase().replace(/[^\x00-\x7f]/g, (c) => {
  const base = c.normalize('NFD')[0];
  return base && base.charCodeAt(0) < 128 ? base : c;
});
