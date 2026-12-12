// Match countries rather than assuming that every program serves an entire continent.
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const aliases: Record<string, string[]> = {
  US: ['usa', 'u s', 'u s a', 'united states of america', 'american residents', 'philadelphia', 'california', 'new york', 'pennsylvania', 'texas'],
  CA: ['canadian', 'canadians', 'quebec', 'ontario', 'toronto', 'vancouver'],
  CD: ['drc', 'dr congo', 'd r congo', 'democratic republic of the congo', 'democratic republic of congo', 'kinshasa'],
  CG: ['republic of the congo', 'congo brazzaville'], GB: ['uk', 'u k', 'british', 'england'],
  KE: ['kenyan', 'nairobi'], GH: ['ghanaian', 'accra'], NG: ['nigerian', 'lagos'], IN: ['indian'],
  MX: ['mexican'], BR: ['brazilian'], UG: ['ugandan'], DE: ['german'], FR: ['french residents'],
};
const clean = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const countries = new Map<string,string>();
for (let i = 0; i < 676; i++) {
  const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26);
  const name = countryNames.of(code);
  if (name && name !== code && !['UN','EU','ZZ'].includes(code)) countries.set(clean(name), code);
  for (const name of aliases[code] || []) countries.set(name, code);
}
const matcher = new RegExp('\\b(' + [...countries.keys()].sort((a,b) => b.length-a.length).join('|') + ')\\b', 'g');
export function countryCodes(value: string): string[] {
  const text = clean(value.replace(/\bUS\b/g, 'United States'));
  return [...new Set((text.match(matcher) || []).map(term => countries.get(term)!))];
}
export function projectLocation(solution: any): string {
  return String(solution.targetLocation || solution.launchLocation ||
    [solution.city || solution.locationCity, solution.region || solution.state || solution.locationRegion,
      solution.country || solution.locationCountry].filter(Boolean).join(', ') || solution.location || '').trim();
}

export function geographyFits(location: string, regionId: string, evidence: string, funding: boolean): boolean {
  const target = countryCodes(location);
  const scope = countryCodes(evidence);
  const terms = clean(evidence);
  if (/\b(except|excluding|ineligible|not eligible|not open to)\b/.test(terms) && funding) return false;
  if (scope.length && !scope.some(code => target.includes(code))) return false;
  if (!funding) return true;
  const local = ['philadelphia','quebec','ontario','toronto','vancouver','california','new york','pennsylvania','texas'];
  if (local.some(place => terms.includes(place) && !clean(location).includes(place))) return false;
  if (scope.length) return true;
  if (/\b(worldwide|globally|all countries|any country|anywhere in the world|all nationalities|open globally|global eligibility)\b/.test(terms)) return true;
  if (/\bsub saharan africa\b/.test(terms)) return regionId === 'sub_saharan_africa';
  return false;
}
