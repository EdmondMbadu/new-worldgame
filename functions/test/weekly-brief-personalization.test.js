const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BRIEF_MAX_RESEARCH_PACKS,
  BRIEF_PACK_RESERVATION_USD,
  BRIEF_WEEKLY_AI_BUDGET_USD,
  buildBriefSolutionProfile,
  buildBriefEditionPlan,
  personalizeBriefContent,
  mergeBriefHistory,
} = require('../lib/brief-personalization');
const { chooseFeature, featureUrl } = require('../lib/brief-discovery');
const { geographyFits, projectLocation } = require('../lib/brief-geography');

const now = Date.now();
const date = new Date(now - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
function recipient(overrides = {}) {
  return {
    userEmail: 'maker@example.org',
    solutionId: 'solar-cold-storage',
    solutionTitle: 'Solar Cold Storage for Ghanaian Farmers',
    solutionDescription: 'Solar-powered cold rooms reduce post-harvest food loss for smallholder farmers in Ghana.',
    solutionArea: '',
    sdgs: ['SDG2 Zero Hunger', 'SDG7 Affordable and Clean Energy'],
    location: 'Accra, Ghana',
    briefSelectionSource: 'fallback',
    ...overrides,
  };
}
function source(i, kind = 'news', overrides = {}) {
  const funding = kind === 'funding';
  return {
    kind,
    title: funding ? `Solar agriculture innovation grant ${i}` : `Solar cold-chain research ${i}`,
    url: `https://source${i}.example.org/item`,
    publisher: `Publisher ${i}`,
    relevance: funding ? 'Supports agriculture innovation and smallholder farmers in Ghana and Sub-Saharan Africa.' : 'Research on solar cold storage and food loss for farmers.',
    evidence: funding ? 'Eligible organizations in Ghana and Sub-Saharan Africa may apply to the agriculture innovation program.' : `Published on ${date}. The study evaluates solar cold storage for smallholder farmers.`,
    date: funding ? '' : date,
    deadline: funding ? 'Rolling' : '',
    eligibility: funding ? 'Organizations in Ghana and Sub-Saharan Africa may apply.' : '',
    nextAction: funding ? 'Check eligibility' : 'Read the study',
    score: 90,
    status: 'verified',
    reason: '',
    checkedAt: now,
    ...overrides,
  };
}

test('profiles use descriptions and SDGs when legacy solution areas are missing', () => {
  const profile = buildBriefSolutionProfile(recipient());
  assert.equal(profile.primaryTopic, 'food_agriculture');
  assert.equal(profile.regionId, 'sub_saharan_africa');
  assert.ok(profile.keywords.includes('solar'));
  assert.ok(profile.confidence >= 0.75);
});

test('profiling handles legacy language without substring geography mistakes', () => {
  assert.equal(buildBriefSolutionProfile(recipient({ solutionTitle: 'Aging with Dignity', solutionDescription: 'Healthcare for older adults', sdgs: [] })).primaryTopic, 'health_wellbeing');
  assert.equal(buildBriefSolutionProfile(recipient({ solutionTitle: 'Sustainable Alternative Protein', solutionDescription: 'Plant based nutrition', sdgs: [] })).primaryTopic, 'food_agriculture');
  assert.equal(buildBriefSolutionProfile(recipient({ solutionTitle: 'Community Tree Inventory', solutionDescription: 'Mapping trees and urban forestry', sdgs: [] })).primaryTopic, 'biodiversity_land');
  const noFalseIndia = buildBriefSolutionProfile(recipient({ solutionTitle: 'Vacant Lots', solutionDescription: 'Environmental decline in neglected urban spaces', sdgs: [], location: '' }));
  assert.equal(noFalseIndia.regionId, 'global');
  assert.equal(buildBriefSolutionProfile(recipient({ solutionDescription: 'A clean-water initiative in India', sdgs: [], location: '' })).regionId, 'south_asia');
});

test('edition planning assigns every recipient while keeping research packs bounded', () => {
  const topicInputs = [
    ['solar energy', 'SDG7'], ['school literacy', 'SDG4'], ['maternal health', 'SDG3'],
    ['clean water', 'SDG6'], ['urban transit', 'SDG11'], ['wildlife conservation', 'SDG15'],
    ['peace justice', 'SDG16'], ['women equality', 'SDG5'], ['small business jobs', 'SDG8'],
    ['housing poverty', 'SDG1'], ['ocean fisheries', 'SDG14'], ['digital partnership', 'SDG17'],
  ];
  const recipients = Array.from({ length: 72 }, (_, index) => {
    const [description, sdg] = topicInputs[index % topicInputs.length];
    return recipient({
      userEmail: `person${index}@example.org`, solutionId: `solution-${index}`,
      solutionTitle: description, solutionDescription: `${description} in ${index % 3 ? 'Ghana' : 'Canada'}`,
      sdgs: [sdg], location: index % 3 ? 'Ghana' : 'Canada',
    });
  });
  const plan = buildBriefEditionPlan(recipients, '2026-09-27');
  assert.equal(plan.recipients.length, recipients.length);
  assert.ok(Object.keys(plan.packs).length <= BRIEF_MAX_RESEARCH_PACKS);
  for (const item of plan.recipients) {
    assert.ok(plan.packs[item.briefPackId]);
    assert.equal(item.briefEditionKey, '2026-09-27');
  }
  assert.ok(BRIEF_WEEKLY_AI_BUDGET_USD < 5);
  assert.ok(BRIEF_MAX_RESEARCH_PACKS * BRIEF_PACK_RESERVATION_USD <= BRIEF_WEEKLY_AI_BUDGET_USD);
});

test('personalization chooses verified topical sources, suppresses recent links and explains the concrete fit', () => {
  const profile = buildBriefSolutionProfile(recipient());
  const sources = [
    ...Array.from({ length: 7 }, (_, index) => source(index, 'news')),
    ...Array.from({ length: 7 }, (_, index) => source(index + 10, 'funding')),
    source(99, 'funding', { relevance: 'Only organizations in Germany may apply.', evidence: 'Only organizations in Germany may apply.', eligibility: 'Organizations in Germany only.' }),
  ];
  const history = [
    { url: sources[0].url, kind: 'news', sentAt: now - 1000 },
    { url: sources[7].url, kind: 'funding', sentAt: now - 1000 },
  ];
  const result = personalizeBriefContent(sources, profile, recipient().solutionTitle, 'food-ghana', 'maker:week', history, now);
  assert.ok(result.validNewsCount >= 3);
  assert.ok(result.validFundersCount >= 3);
  assert.ok(!result.selectedUrls.some(item => item.url === sources[0].url));
  assert.ok(!result.selectedUrls.some(item => item.url === sources[7].url));
  assert.ok(!result.selectedUrls.some(item => item.url === sources.at(-1).url));
  assert.ok(result.quality.matchedKeywords.includes('solar'));
  assert.ok(!result.newsHtml.includes('Solar Cold Storage for Ghanaian Farmers'));
  assert.ok(result.fundersHtml.includes('confirm final applicant eligibility'));
  assert.equal(result.quality.newSourceRatio, 1);
});

test('recipient seed rotates equally relevant items without weakening verification', () => {
  const profile = buildBriefSolutionProfile(recipient());
  const sources = Array.from({ length: 9 }, (_, index) => source(index, 'news'));
  const first = personalizeBriefContent(sources, profile, recipient().solutionTitle, 'food-global', 'person-a:week', [], now);
  const second = personalizeBriefContent(sources, profile, recipient().solutionTitle, 'food-global', 'person-b:week', [], now);
  assert.notDeepEqual(first.selectedUrls.map(item => item.url), second.selectedUrls.map(item => item.url));
});

test('history keeps only recent normalized links and the latest send time', () => {
  const merged = mergeBriefHistory(
    [{ url: 'https://example.org/a?utm_source=old', kind: 'news', sentAt: now - 1000 }],
    [{ url: 'https://example.org/a', kind: 'news', sentAt: now }, { url: 'javascript:bad', kind: 'funding', sentAt: now }],
    now
  );
  assert.deepEqual(merged, [{ url: 'https://example.org/a', kind: 'news', sentAt: now }]);
});

test('project geography wins and Canadian-only calls cannot pass on a US, global or Mexican profile', () => {
  assert.equal(projectLocation({targetLocation:'DR Congo', location:'Philadelphia'}), 'DR Congo');
  for (const region of ['Philadelphia, United States', 'Mexico', '']) {
    assert.equal(geographyFits(region,'north_america','Canadian applicants only',true),false);
  }
  assert.equal(geographyFits('Kenya','sub_saharan_africa','Kenyan cooperatives',true),true);
  assert.equal(geographyFits('','global','Applicants from any country',true),true);
  assert.equal(geographyFits('DR Congo','sub_saharan_africa','Mexican nonprofits only',true),false);
  assert.equal(geographyFits('Ghana','sub_saharan_africa','Open to organizations',true),false);
});

test('never pad a sparse issue with seen, syndicated, off-topic, excluded, or stale content', () => {
  const profile = buildBriefSolutionProfile(recipient());
  const items = [source(1),source(2),source(3,'news',{title:source(2).title}),
    source(4,'news',{title:'Lunar travel', evidence:'An unrelated story.',relevance:'Solar storage for farmers'}),
    source(5,'news',{date:new Date(now - 15 * 86400000).toISOString().slice(0,10)}),
    source(6,'funding',{deadline:''}),source(7,'funding',{url:source(1).url}),source(8)];
  const pick = history => personalizeBriefContent(items, profile, 'Solar', 'pack', 'seed', history, now, [source(8).url]);
  const first = pick([]);
  assert.equal(first.selectedUrls.length,2);
  assert.equal(new Set(first.selectedUrls.map(x => x.url)).size,2);
  assert.deepEqual(pick(first.selectedUrls).selectedUrls,[]);
});

test('discovery prioritizes relevant public teams, rotates, and skips private or unapproved work', () => {
  const base = {title:'Clean energy',moderationLegacyExempt:true,statusForPublication:'approved',sdgs:['SDG 7']};
  const pool = [{...base,solutionId:'read'}, {...base,solutionId:'join',broadcastStatus:'active'},
    {...base,solutionId:'private',isPrivate:true}, {...base,solutionId:'pending',statusForPublication:'pending'},
    {...base,solutionId:'different',sdgs:['SDG 12'],broadcastStatus:'active'}];
  const choose = history => chooseFeature(pool, {email:'test@example.com',sdgsSelected:['7']},'week',history,now);
  assert.equal(choose([]).solution.solutionId,'join');
  const seen = id => ({kind:'feature',url:featureUrl(id),sentAt:now});
  assert.equal(choose([seen('join')]).solution.solutionId,'read');
  assert.equal(choose([seen('join'),seen('read'),seen('different')]),undefined);
});

test('the same research pool gives two different projects distinct, evidenced funding and articles', () => {
  const water = recipient({solutionTitle:'Clean Drinking Water', solutionDescription:'Drinking water purification', sdgs:['6']});
  const pool = [source(1),source(2,'funding'),
    source(3, 'news',{title:'Drinking water study',evidence:'New drinking water purification techniques',relevance:'Compare filtration methods.'}),
    source(4, 'funding',{title:'Drinking water funding',evidence:'Funding for drinking water purification in Ghana',relevance:'Review filtration costs.'})];
  const select = input => personalizeBriefContent(pool,buildBriefSolutionProfile(input),input.solutionTitle,'pool','week',[],now);
  const first = select(recipient());
  const second = select(water);
  assert.deepEqual(first.selectedUrls.map(i => i.url).sort(),[pool[0].url,pool[1].url]);
  assert.deepEqual(second.selectedUrls.map(i => i.url).sort(),[pool[2].url,pool[3].url]);
});

test('Socratic Lens keeps evidenced AI education matches without relaxing geography or accepting AI alone', () => {
  const project = recipient({ solutionTitle: 'Socratic Lens', solutionArea: 'AI and Education',
    solutionDescription: 'Students use chatbots. A tutoring system asks targeted questions that adapt to the learner’s reasoning gaps.',
    sdgs: ['SDG4 Quality Education'], location: '' });
  const profile = buildBriefSolutionProfile(project);
  assert.ok(profile.keywords.includes('ai'));
  const grant = {title:'AI Research Open Call', evidence:'Proposal deadline at 6 pm Pacific time.',
    eligibilityEvidence:'Researchers affiliated with accredited universities worldwide.',
    relevance:'AI tutoring, learning and reasoning for students.'};
  const sources = [
    source(1, 'news', {title:'How AI Can Help Students Improve Their Own Thinking', evidence:'A recent study about artificial intelligence.'}),
    source(2, 'funding', grant),
    source(3, 'funding', {...grant, eligibilityEvidence:'United States applicants only.', topicEvidence:'How artificial intelligence changes education.'}),
    source(4, 'funding', {...grant, topicEvidence:'Studying how artificial intelligence affects schools.'}),
    source(5, 'news', {title:'Teaching critical thinking', evidence:'New techniques to help learners reason about problems.'}),
    source(6, 'news', {title:'AI in real estate', evidence:'Reports on housing costs.', relevance:'AI and education for students.'}),
  ];
  const pick = history => personalizeBriefContent(sources, profile, project.solutionTitle, 'test', 'seed', history, now);
  const result = pick([]);
  assert.equal(result.validNewsCount,2);
  assert.equal(result.validFundersCount,1);
  assert.deepEqual(result.review.map(item => item.selected),[true,false,false,true,true,false]);
  assert.match(result.review[2].reason,/geographic/);
  assert.match(result.review[1].reason,/topic/);
  assert.equal(pick(result.selectedUrls).selectedUrls.length,0);
});

test('grounded synonyms only travel with the project that actually contains the quoted need', () => {
  const input=recipient({solutionTitle:'Longer journeys',solutionDescription:'Keeping produce chilled in transit',sdgs:[],location:''});
  const grant=source(88,'funding',{title:'Transport equipment grants',
    evidence:'Refrigerated delivery vehicles for perishable goods.',
    topicEvidence:'Funding mobile refrigeration on rural delivery routes.',
    projectEvidence:'Keeping produce chilled in transit',
    eligibilityEvidence:'Cooperatives and nonprofits may apply.',
    geographyEvidence:'Open to applicants worldwide.'});
  const pick=(description,source)=>personalizeBriefContent([source],buildBriefSolutionProfile(input),
    input.solutionTitle,'shared','seed',[],now,[],description);
  assert.equal(pick(input.solutionDescription,grant).validFundersCount,1);
  assert.equal(pick('A different project in the same cohort',grant).validFundersCount,0);
  assert.equal(pick(input.solutionDescription,{...grant,geographyEvidence:'Canadian residents only'}).validFundersCount,0);
  assert.equal(pick(input.solutionDescription,{...grant,geographyEvidence:''}).validFundersCount,0);
  assert.equal(pick(input.solutionDescription,{...grant,status:'rejected'}).validFundersCount,0);
});

test('food recovery coverage can match a waste reduction project without endorsing broad local grants', () => {
  const input=recipient({solutionTitle:'Addressing food inequity and waste reduction',solutionDescription:'Food inequity in urban Philadelphia',sdgs:['SDG2'],location:''});
  const result=personalizeBriefContent([
    source(10,'news',{title:'Expanding food recovery at a market',evidence:'Growers and nonprofits are finding practical solutions to reduce food waste.'}),
    source(11,'funding',{title:'City improvement awards',evidence:'Neighborhood revitalization and local projects.', eligibilityEvidence:'Only eligible organizations in Philadelphia may apply.'})
  ],buildBriefSolutionProfile(input),input.solutionTitle,'shared','seed',[],now);
  assert.equal(result.validNewsCount,1);
  assert.equal(result.validFundersCount,0);
});
