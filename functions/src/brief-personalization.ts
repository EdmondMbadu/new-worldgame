import { countryCodes, geographyFits } from './brief-geography';
import { createHash } from 'node:crypto';
import {
  BriefSource,
  evidenceInPage,
  eligibleSource,
  normalizeSourceUrl,
  renderBriefSources,
  DAY_MS,
} from './brief-sources';

export const BRIEF_MAX_RESEARCH_PACKS = 18;
export const BRIEF_WEEKLY_AI_BUDGET_USD = 4.25;
export const BRIEF_PACK_RESERVATION_USD = 0.22;
export const BRIEF_HISTORY_WINDOW_MS = 8 * 7 * 24 * 60 * 60 * 1000;

export type BriefTopicId =
  | 'climate_energy'
  | 'food_agriculture'
  | 'water_oceans'
  | 'health_wellbeing'
  | 'education_skills'
  | 'poverty_housing_finance'
  | 'cities_infrastructure'
  | 'jobs_entrepreneurship'
  | 'equality_inclusion'
  | 'peace_governance'
  | 'biodiversity_land'
  | 'circular_economy'
  | 'culture_community'
  | 'technology_partnerships';

type TopicDefinition = {
  id: BriefTopicId;
  label: string;
  sdgs: number[];
  terms: string[];
};

const TOPICS: TopicDefinition[] = [
  { id: 'climate_energy', label: 'Climate and clean energy', sdgs: [7, 13], terms: ['climate', 'carbon', 'emission', 'emissions', 'renewable', 'solar', 'wind', 'energy', 'decarbonization', 'decarbonize', 'decarbonizing', 'atmosphere', 'resilience', 'adaptation', 'heat', 'electricity', 'glacier', 'glaciers', 'polar', 'sea level', 'extreme weather'] },
  { id: 'food_agriculture', label: 'Food systems and agriculture', sdgs: [2], terms: ['food', 'farm', 'farmer', 'farmers', 'agriculture', 'agricultural', 'crop', 'nutrition', 'hunger', 'soil', 'irrigation', 'livestock', 'supply chain', 'food waste', 'protein', 'alternative protein', 'plant based'] },
  { id: 'water_oceans', label: 'Water, sanitation and oceans', sdgs: [6, 14], terms: ['water', 'sanitation', 'wastewater', 'ocean', 'marine', 'fish', 'coastal', 'river', 'drinking water', 'sewage', 'aquatic'] },
  { id: 'health_wellbeing', label: 'Health and wellbeing', sdgs: [3], terms: ['health', 'healthy', 'healthcare', 'clinic', 'clinics', 'medical', 'patient', 'disease', 'infection', 'infections', 'mental health', 'wellbeing', 'hospital', 'caregiver', 'public health', 'maternal', 'mother', 'mothers', 'babies', 'childbirth', 'handwashing', 'disability', 'aging', 'older adults', 'elderly', 'senior care'] },
  { id: 'education_skills', label: 'Education and skills', sdgs: [4], terms: ['education', 'school', 'student', 'teacher', 'learning', 'curriculum', 'literacy', 'training', 'university', 'college', 'youth', 'youth skills'] },
  { id: 'poverty_housing_finance', label: 'Poverty, housing and financial inclusion', sdgs: [1, 10], terms: ['poverty', 'housing', 'homeless', 'homebuyer', 'mortgage', 'financial inclusion', 'income inequality', 'low income', 'affordable housing', 'social protection', 'wealth', 'wealth gap', 'economic inclusion', 'inclusive economy', 'inclusive economies'] },
  { id: 'cities_infrastructure', label: 'Sustainable cities and infrastructure', sdgs: [9, 11], terms: ['city', 'urban', 'transport', 'mobility', 'infrastructure', 'building', 'construction', 'transit', 'public space', 'smart city', 'waste management'] },
  { id: 'jobs_entrepreneurship', label: 'Jobs, livelihoods and entrepreneurship', sdgs: [8], terms: ['job', 'jobs', 'employment', 'worker', 'workforce', 'entrepreneur', 'entrepreneurship', 'livelihood', 'economic opportunity', 'small business', 'business idea', 'pitch deck', 'startup', 'labor', 'career'] },
  { id: 'equality_inclusion', label: 'Equality, gender and social inclusion', sdgs: [5, 10], terms: ['gender', 'women', 'girl', 'equality', 'inequality', 'inequity', 'inequities', 'inclusion', 'inclusive', 'marginalized', 'refugee', 'immigrant', 'indigenous', 'accessibility', 'racial justice'] },
  { id: 'peace_governance', label: 'Peace, justice and governance', sdgs: [16], terms: ['peace', 'justice', 'governance', 'democracy', 'civic', 'conflict', 'violence', 'legal', 'policy', 'human rights', 'institution', 'institutions', 'corruption', 'transparency', 'accountability', 'public services'] },
  { id: 'biodiversity_land', label: 'Biodiversity and land', sdgs: [15], terms: ['biodiversity', 'forest', 'forestry', 'tree', 'trees', 'wildlife', 'ecosystem', 'land restoration', 'conservation', 'species', 'habitat', 'deforestation', 'nature'] },
  { id: 'circular_economy', label: 'Circular economy, waste and pollution', sdgs: [12], terms: ['waste', 'recycling', 'recycle', 'plastic', 'pollution', 'circular economy', 'reuse', 'compost', 'landfill', 'incinerator', 'electronic waste', 'e-waste', 'sustainable beauty', 'cosmetics'] },
  { id: 'culture_community', label: 'Culture, heritage and community life', sdgs: [], terms: ['culture', 'cultural', 'culinary', 'cuisine', 'heritage', 'arts', 'artist', 'music', 'tradition', 'traditions', 'museum', 'creative', 'tourism', 'recipe'] },
  { id: 'technology_partnerships', label: 'Technology and cross-sector partnerships', sdgs: [9, 17], terms: ['technology', 'digital', 'artificial intelligence', ' ai ', 'data', 'platform', 'internet', 'partnership', 'coalition', 'collaboration', 'innovation', 'funding gap', 'sdg finance'] },
];

const TOPIC_BY_ID = new Map(TOPICS.map(topic => [topic.id, topic]));
const STOP_WORDS = new Set([
  'about', 'after', 'again', 'against', 'also', 'among', 'because', 'being', 'between',
  'could', 'from', 'have', 'into', 'more', 'most', 'other', 'over', 'project', 'solution',
  'some', 'such', 'their', 'there', 'these', 'they', 'this', 'through', 'using', 'very',
  'want', 'where', 'which', 'while', 'with', 'would', 'your', 'help', 'people', 'world',
  'global', 'create', 'make', 'need', 'needs', 'work', 'working', 'community', 'communities',
  'program', 'support', 'development', 'initiative', 'local', 'research', 'access', 'funding', 'projects', 'improve', 'sustainable', 'better', 'building', 'opportunity', 'international', 'nbsp', 'that', 'what', 'aren', 'will', 'than', 'then', 'when', 'were', 'been',
]);

type RegionDefinition = { id: string; label: string; terms: string[] };
const REGIONS: RegionDefinition[] = [
  { id: 'north_america', label: 'North America', terms: ['united states', ' usa ', ' u.s.', 'canada', 'mexico', 'philadelphia', 'california', 'new york', 'florida', 'texas', 'chicago', 'boston', 'washington dc'] },
  { id: 'latin_america_caribbean', label: 'Latin America and the Caribbean', terms: ['latin america', 'caribbean', 'brazil', 'colombia', 'argentina', 'chile', 'peru', 'ecuador', 'guatemala', 'haiti', 'jamaica'] },
  { id: 'europe_central_asia', label: 'Europe and Central Asia', terms: ['europe', 'european union', 'united kingdom', 'france', 'germany', 'italy', 'spain', 'netherlands', 'ukraine', 'kazakhstan'] },
  { id: 'sub_saharan_africa', label: 'Sub-Saharan Africa', terms: ['sub-saharan', 'africa', 'ghana', 'nigeria', 'kenya', 'uganda', 'rwanda', 'ethiopia', 'senegal', 'south africa', 'congo', 'drc', 'tanzania'] },
  { id: 'middle_east_north_africa', label: 'Middle East and North Africa', terms: ['middle east', 'north africa', 'egypt', 'morocco', 'tunisia', 'jordan', 'lebanon', 'israel', 'palestine', 'turkiye', 'turkey'] },
  { id: 'south_asia', label: 'South Asia', terms: ['south asia', 'india', 'pakistan', 'bangladesh', 'nepal', 'sri lanka', 'afghanistan', 'bhutan'] },
  { id: 'east_asia_pacific', label: 'East Asia and the Pacific', terms: ['east asia', 'southeast asia', 'pacific', 'china', 'japan', 'korea', 'indonesia', 'philippines', 'vietnam', 'thailand', 'australia', 'new zealand'] },
];

export type BriefSolutionProfile = {
  primaryTopic: BriefTopicId;
  secondaryTopic?: BriefTopicId;
  topicLabel: string;
  regionId: string;
  regionLabel: string;
  location: string;
  keywords: string[];
  concepts?: string[];
  confidence: number;
  signals: string[];
};

export type BriefPackDefinition = {
  id: string;
  label: string;
  topic: BriefTopicId;
  regionId: string;
  editionKey: string;
  recipientCount: number;
  context: string;
};

export type BriefRecipientInput = {
  userEmail: string;
  solutionId: string;
  solutionTitle: string;
  solutionDescription?: string;
  solutionArea?: string;
  sdgs?: string[];
  location?: string;
  briefSelectionSource?: 'user_selected' | 'fallback';
};

export type AssignedBriefRecipient<T extends BriefRecipientInput> = T & {
  briefEditionKey: string;
  briefPackId: string;
  briefProfile: BriefSolutionProfile;
};

export type BriefEditionPlan<T extends BriefRecipientInput> = {
  editionKey: string;
  packs: Record<string, BriefPackDefinition>;
  recipients: AssignedBriefRecipient<T>[];
};

export type BriefHistoryItem = { url: string; sentAt: number; kind: 'news' | 'funding' | 'feature'; title?: string };

export type PersonalizedBriefContent = {
  fundersHtml: string;
  newsHtml: string;
  validFundersCount: number;
  validNewsCount: number;
  selectedUrls: BriefHistoryItem[];
  review: Array<{ selected: boolean; reason: string }>;
  quality: {
    packId: string;
    profileConfidence: number;
    newSourceRatio: number;
    matchedKeywords: string[];
  };
};

const normalize = (value: unknown): string => ` ${String(value || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
const containsTerm = (normalizedText: string, term: string): boolean => {
  const needle = normalize(term).trim();
  return !!needle && normalizedText.includes(` ${needle} `);
};

export function sdgNumbers(values: unknown): number[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap(value => {
    const match = String(value || '').match(/(?:sdg\s*)?(\d{1,2})/i);
    const number = match ? Number(match[1]) : NaN;
    return Number.isInteger(number) && number >= 1 && number <= 17 ? [number] : [];
  });
}

// Each group counts once. A topic like AI needs a second, independent signal
// (e.g. students or tutoring) even when the project title contains "AI".
const CONCEPTS = [
  ['ai', 'artificial intelligence', 'generative ai', 'chatbot', 'chatbots', 'large language model', 'llm'],
  ['education', 'educational', 'student', 'students', 'learner', 'learners', 'school', 'schools', 'k 12', 'teaching', 'tutor', 'tutors', 'tutoring'],
  ['critical thinking', 'socratic', 'reasoning', 'metacognition', 'inquiry based learning'],
  ['solar', 'photovoltaic', 'photovoltaics', 'pv'],
  ['clinic', 'clinics', 'health centre', 'health center', 'health facilities', 'hospital', 'hospitals'],
  ['electricity', 'electrification', 'electric power', 'power supply'],
  ['agriculture', 'agricultural', 'farming', 'farmers', 'smallholders'],
  ['food access', 'food inequity', 'food equity', 'food insecurity', 'food security', 'access to fresh food', 'food justice', 'hunger relief'],
  ['food waste', 'food recovery', 'food rescue', 'surplus food', 'food loss', 'wasted food'],
  ['cold storage', 'cold chain', 'refrigeration'],
  ['drinking water', 'potable water', 'safe water'],
  ['sanitation', 'wastewater', 'sewage'],
];
function conceptsIn(text: string): string[] {
  return CONCEPTS.filter(group => group.some(term => containsTerm(text, term))).map(group => group[0]);
}

function keywordList(title: string, area: string, description: string): string[] {
  const weighted = `${title} ${title} ${area} ${area} ${description}`;
  const counts = new Map<string, number>();
  normalize(weighted).trim().split(' ').forEach(token => {
    if ((token.length < 4 && token !== 'ai' && token !== 'pv') || STOP_WORDS.has(token) || /^\d+$/.test(token)) return;
    counts.set(token, (counts.get(token) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14).map(([token]) => token);
}

export function buildBriefSolutionProfile(input: BriefRecipientInput): BriefSolutionProfile {
  const title = String(input.solutionTitle || '').trim();
  const area = String(input.solutionArea || '').trim();
  const description = String(input.solutionDescription || '').trim();
  const titleText = normalize(title);
  const areaText = normalize(area);
  const descriptionText = normalize(description);
  const sdgs = sdgNumbers(input.sdgs);
  const scores = TOPICS.map(topic => {
    let score = topic.sdgs.filter(sdg => sdgs.includes(sdg)).length * 7;
    for (const term of topic.terms) {
      const needle = normalize(term).trim();
      if (!needle) continue;
      if (containsTerm(titleText, needle)) score += 6;
      if (containsTerm(areaText, needle)) score += 4;
      if (containsTerm(descriptionText, needle)) score += 2;
    }
    return { topic, score };
  }).sort((a, b) => b.score - a.score || a.topic.id.localeCompare(b.topic.id));
  const primary = scores[0]?.score ? scores[0] : { topic: TOPIC_BY_ID.get('technology_partnerships')!, score: 0 };
  const secondary = scores[1]?.score >= Math.max(4, primary.score * 0.45) ? scores[1] : undefined;
  const location = String(input.location || '').trim().slice(0, 160);
  const geographicText = normalize(location || `${title} ${description.slice(0, 1400)}`);
  const region = REGIONS.map(candidate => ({
    candidate,
    score: candidate.terms.reduce((total, term) => total + (containsTerm(geographicText, term) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score)[0];
  const regionId = region?.score ? region.candidate.id : 'global';
  const regionLabel = region?.score ? region.candidate.label : 'Global or location not specified';
  const signals = [
    ...sdgs.slice(0, 4).map(number => `SDG ${number}`),
    ...(area ? [area.slice(0, 100)] : []),
    ...(location ? [location] : []),
  ];
  const confidence = Math.max(0.25, Math.min(1, (primary.score + (description.length >= 80 ? 5 : 0) + (sdgs.length ? 4 : 0)) / 22));
  return {
    primaryTopic: primary.topic.id,
    ...(secondary ? { secondaryTopic: secondary.topic.id } : {}),
    topicLabel: primary.topic.label,
    regionId,
    regionLabel,
    location: location || (countryCodes(geographicText).length === 1 ? geographicText.trim().slice(0, 300) : ''),
    keywords: keywordList(title, area, description),
    concepts: conceptsIn(normalize([title, area, description].join(' '))),
    confidence: Number(confidence.toFixed(2)),
    signals,
  };
}

function representativeContext<T extends BriefRecipientInput>(recipients: Array<{ recipient: T; profile: BriefSolutionProfile }>): string {
  const keywordCounts = new Map<string, number>();
  recipients.forEach(({ profile }) => profile.keywords.forEach(keyword => keywordCounts.set(keyword, (keywordCounts.get(keyword) || 0) + 1)));
  const common = [...keywordCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 18).map(([word]) => word);
  const projects = [...new Map(recipients.map(item => [item.recipient.solutionId, item])).values()];
  const examples = projects.sort((a,b) => b.profile.confidence - a.profile.confidence).slice(0, 9).map(({ recipient }) => {
    const summary = String(recipient.solutionDescription || '').replace(/\s+/g, ' ').trim().slice(0, 150);
    return `- ${recipient.location?.slice(0,70) || "Global"} | ${String(recipient.solutionTitle || 'Untitled').slice(0, 120)}${summary ? `: ${summary}` : ''}`;
  });
  return `Common solution terms: ${common.join(', ') || 'cross-sector social impact'}.\nRepresentative solution needs:\n${examples.join('\n')}`;
}

export function buildBriefEditionPlan<T extends BriefRecipientInput>(
  recipients: T[],
  editionKey: string,
  maxPacks = BRIEF_MAX_RESEARCH_PACKS
): BriefEditionPlan<T> {
  const profiled = recipients.map(recipient => ({ recipient, profile: buildBriefSolutionProfile(recipient) }));
  const activeTopics = [...new Set(profiled.map(item => item.profile.primaryTopic))].sort();
  const basePackIds = new Map(activeTopics.map(topic => [topic, `topic_${topic}_global`]));
  const regionalCounts = new Map<string, number>();
  profiled.forEach(({ profile, recipient }) => {
    if (profile.regionId === 'global') return;
    const key = `topic_${profile.primaryTopic}_region_${profile.regionId}`;
    const weight = recipient.briefSelectionSource === 'user_selected' ? 3 : 1;
    regionalCounts.set(key, (regionalCounts.get(key) || 0) + weight);
  });
  const availableRegionalSlots = Math.max(0, maxPacks - basePackIds.size);
  const selectedRegional = new Set(
    [...regionalCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, availableRegionalSlots).map(([key]) => key)
  );
  const assignments = profiled.map(item => {
    const regionalKey = `topic_${item.profile.primaryTopic}_region_${item.profile.regionId}`;
    const packId = item.profile.regionId !== 'global' && selectedRegional.has(regionalKey)
      ? regionalKey
      : basePackIds.get(item.profile.primaryTopic)!;
    return { ...item, packId };
  });
  const packs: Record<string, BriefPackDefinition> = {};
  const grouped = new Map<string, typeof assignments>();
  assignments.forEach(item => {
    if (!grouped.has(item.packId)) grouped.set(item.packId, []);
    grouped.get(item.packId)!.push(item);
  });
  grouped.forEach((items, id) => {
    const first = items[0].profile;
    const topic = TOPIC_BY_ID.get(first.primaryTopic)!;
    const regionId = id.includes('_region_') ? first.regionId : 'global';
    const regionLabel = regionId === 'global' ? 'global and broadly accessible opportunities' : first.regionLabel;
    packs[id] = {
      id,
      label: `${topic.label} — ${regionLabel}`,
      topic: topic.id,
      regionId,
      editionKey,
      recipientCount: items.length,
      context: JSON.stringify({
        edition: editionKey,
        researchCohort: topic.label,
        geography: regionLabel,
        focusTerms: topic.terms,
        representativeNeeds: representativeContext(items),
      }),
    };
  });
  return {
    editionKey,
    packs,
    recipients: assignments.map(({ recipient, profile, packId }) => ({
      ...recipient,
      briefEditionKey: editionKey,
      briefPackId: packId,
      briefProfile: profile,
    })),
  };
}

function hashNumber(value: string): number {
  return parseInt(createHash('sha256').update(value).digest('hex').slice(0, 8), 16);
}

export function briefRecipientHistoryId(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 40);
}

export function mergeBriefHistory(existing: BriefHistoryItem[], additions: BriefHistoryItem[], now = Date.now()): BriefHistoryItem[] {
  const byUrl = new Map<string, BriefHistoryItem>();
  [...existing, ...additions].forEach(item => {
    const url = normalizeSourceUrl(item.url);
    if (!url || item.sentAt < now - BRIEF_HISTORY_WINDOW_MS) return;
    const prior = byUrl.get(url);
    if (!prior || item.sentAt > prior.sentAt) byUrl.set(url, { ...item, url });
  });
  return [...byUrl.values()].sort((a, b) => b.sentAt - a.sentAt).slice(0, 80);
}

function storyKey(title = ''): string {
  return normalize(title.split(/\s[|–—]\s/)[0]).trim();
}

function urlKey(input: string): string {
  const normalized = normalizeSourceUrl(input);
  if (!normalized) return '';
  const url = new URL(normalized);
  url.searchParams.sort();
  return url.toString().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

export function personalizeBriefContent(
  sources: BriefSource[], profile: BriefSolutionProfile, solutionTitle: string, packId: string,
  recipientSeed: string, history: BriefHistoryItem[] = [], now = Date.now(), excluded: string[] = [],
  projectDescription = ''
): PersonalizedBriefContent {
  const recent = history.filter(item => item.sentAt >= now - BRIEF_HISTORY_WINDOW_MS);
  const urls = new Set([...recent.map(item => urlKey(item.url)), ...excluded.map(urlKey)]);
  const titles = new Set(recent.map(item => storyKey(item.title)).filter(Boolean));
  const topic = TOPIC_BY_ID.get(profile.primaryTopic)!;
  const project = normalize(solutionTitle);
  const anchors = profile.keywords.filter(term => !countryCodes(term).length);
  const review = sources.map(source => ({ selected: false, reason: source.reason }));
  const concepts = profile.concepts ?? conceptsIn(normalize([solutionTitle, ...anchors].join(' ')));
  const candidates = sources.flatMap((source, index) => {
    const decision = review[index];
    if (source.status === 'verified') decision.reason = 'Outside the verification, publication or deadline window.';
    if (!eligibleSource(source, now)) return [];
    const funding = source.kind === 'funding';
    // A generated explanation is never evidence of geography or subject matter.
    const evidence = [source.title, source.evidence, source.topicEvidence].join(' ');
    const text = normalize(evidence);
    const scope = funding ? [source.eligibilityEvidence || source.eligibility, source.geographyEvidence].join(' ').trim() : evidence;
    decision.reason = 'The project location does not match the documented geographic scope.';
    if (!scope || !geographyFits(profile.location, profile.regionId, scope, funding)) return [];
    const matches = anchors.filter(term => containsTerm(text, term) ||
      (term.length >= 5 && containsTerm(text, term.endsWith('s') ? term.slice(0, -1) : term + 's')));
    const direct = matches.filter(term => containsTerm(project, term));
    const terms = topic.terms.filter(term => containsTerm(text, term));
    const shared = conceptsIn(text).filter(term => concepts.includes(term));
    decision.reason = 'Insufficient topic overlap in the title and verified passages.';
    const specific = matches.filter(term => !['ai', 'pv', 'health', 'energy', 'education', 'food', 'water', 'climate',
      'technology', 'power', 'care', 'clean', 'data', 'access', 'innovation'].includes(term));
    const distinct = new Set(matches.map(term => CONCEPTS.find(group => group.includes(term))?.[0] || term));
    const exactFit = distinct.size >= 2 || (specific.length === 1 && direct.length === 1 &&
      (terms.length || anchors.length === 1));
    // Verify the quoted need against this exact project, even in shared research.
    const paired = !!source.projectEvidence && !!source.topicEvidence && source.score >= 85 &&
      (evidenceInPage(source.projectEvidence, solutionTitle, 16) ||
       evidenceInPage(source.projectEvidence, projectDescription, 16));
    if (!exactFit && shared.length < 2 && !paired) return [];
    const signals = [...new Set([...matches, ...shared])];
    const weight = direct.length * 12 + matches.length * 5 + Math.min(3, terms.length) * 3 +
      source.score / 4 + (!funding && now - Date.parse(source.date) < 7 * DAY_MS ? 7 : 0);
    return [{ source, decision, paired, weight: weight + shared.length * 6 + (paired ? 8 : 0), matches: signals, tie: hashNumber(recipientSeed + source.url) }];
  }).sort((a,b) => b.weight - a.weight || a.tie - b.tie);

  const selected: BriefSource[] = [];
  const hosts = new Set<string>();
  const keywords = new Set<string>();
  for (const {source, matches, decision, paired} of candidates) {
    const key = urlKey(source.url);
    const title = storyKey(source.title);
    const host = new URL(source.url).hostname.replace(/^www\./, '');
    decision.reason = 'Duplicate, recently sent or excluded source.';
    if (!title || urls.has(key) || titles.has(title)) continue;
    decision.reason = 'A higher ranked item from this publisher or category was selected.';
    if (hosts.has(source.kind + ':' + host)) continue;
    if (selected.filter(s => s.kind === source.kind).length >= 3) continue;
    decision.selected = true;
    decision.reason = paired
      ? 'Matched the source passage to “' + source.projectEvidence + '”.'
      : 'Matched on ' + matches.join(', ') + '.';
    urls.add(key);
    titles.add(title);
    hosts.add(source.kind + ':' + host);
    matches.forEach(term => keywords.add(term));
    const reminder = source.kind === 'funding' ? ' Please confirm final applicant eligibility.' : '';
    selected.push({ ...source, relevance: source.relevance + reminder });
  }
  const selectedUrls = selected.map(({url, title, kind}) => ({url: normalizeSourceUrl(url), title, kind, sentAt: now}));
  const validFundersCount = selected.filter(s => s.kind === 'funding').length;
  return {
    fundersHtml: renderBriefSources(selected, 'funding', now),
    newsHtml: renderBriefSources(selected, 'news', now),
    validFundersCount, validNewsCount: selected.length - validFundersCount, selectedUrls, review,
    quality: { packId, profileConfidence: profile.confidence, newSourceRatio: selected.length ? 1 : 0,
      matchedKeywords: [...keywords].slice(0, 8) },
  };
}
