import { Solution } from '../../models/solution';
import { Lane, Lead, plain, summary } from './launch';

// Evergreen starting points. Opening dates and eligibility belong to the publisher.
const topics = {
  education: /\b(education\w*|classroom\w*|student\w*|tutor\w*|teacher\w*|literacy|learners?|schools?|sdg\s*0?4)\b/i,
  technology: /\b(ai|artificial intelligence|digital|app|software|chatbots?|technology|internet|online|edtech|comput\w+|machine learning)\b/i,
  environment: /\b(climate|ecolog\w*|environment\w*|water|solar|energy|forests?|agricultur\w*|conservation|ocean\w*|sdg\s*0?(6|7|13|14|15))\b/i,
  health: /\b(health\w*|medicin\w*|medical|hospitals?|clinics?|vaccin\w*|patients?|disease\w*|sdg\s*0?3)\b/i,
};
type Topic = keyof typeof topics;
type Guide = [string, string, string, string, string, string, ...Topic[]];
const directory: Record<Exclude<Lane, 'reach'>, Guide[]> = {
  publish: [
    ['Edutopia', 'Education', 'https://www.edutopia.org/about/your-turn-write-us/',
      'Turn a classroom experience into a practical strategy other teachers can try.',
      'Pitch a specific grade level, one teaching challenge and the steps a teacher could take tomorrow.', 'Read the pitch guide', 'education'],
    ['ICTworks', 'Technology & development', 'https://www.ictworks.org/write-guest-post-ictworks-today/',
      'Share a hands-on lesson about using technology in development work.',
      'Outline a real implementation problem and what practitioners could learn from it.', 'See guest post guidelines', 'technology'],
    ['Mongabay', 'Environmental reporting', 'https://mongabay.org/opportunities/pitch-mongabay-a-story/',
      'Explore a reported story on the environmental issue behind your solution.',
      'Review the reporting calls and find an independent journalist. Avoid pitching promotion for your own project.', 'Explore reporting calls', 'environment'],
    ['Health Affairs Forefront', 'Health policy', 'https://www.healthaffairs.org/help-for-authors/forefront/requirements',
      'Connect a health challenge to a concrete policy decision.',
      'Check the commentary requirements and gather evidence for your policy recommendation.', 'Read author requirements', 'health'],
    ['Stanford Social Innovation Review', 'Social innovation', 'https://ssir.org/about/submission-guidelines',
      'Share a lesson that other organizations could apply to their own work.',
      'Identify a surprise or tension in your approach. Review the formats before writing a pitch.', 'Read submission guidelines'],
    ['NextBillion', 'Inclusive business', 'https://nextbillion.net/write-for-nextbillion/',
      'Explore the business model behind an idea serving underserved communities.',
      'Explain how the model works, who pays and what others can learn. Check the editorial criteria first.', 'See how to contribute'],
  ],
  fund: [
    ['Tools Competition', 'Education challenge', 'https://tools-competition.org/',
      'Explore a challenge for tools that improve learning and support research.',
      'Check the current tracks and timeline. Describe how you would test an improvement in learning.', 'Check competition tracks', 'education'],
    ['Spencer Foundation', 'Research grant', 'https://www.spencer.org/grant_types/small-research-grant/',
      'Consider a small education research study with an eligible research partner.',
      'Separate your research question from product development. Check who can lead the study and when applications open.', 'Review grant criteria', 'education'],
    ['Fast Forward', 'Tech nonprofit accelerator', 'https://www.ffwd.org/accelerator',
      'Explore support for a nonprofit building technology for social impact.',
      'Check organizational and product-stage requirements before preparing a demo.', 'Review the accelerator', 'technology'],
    ['Climate KIC', 'Climate programs', 'https://www.climate-kic.org/get-involved/open-calls/',
      'Look for calls covering your climate intervention and region.',
      'Filter for geography and applicant type. Note any consortium requirements.', 'Check open calls', 'environment'],
    ['Grand Challenges', 'Health & development grants', 'https://www.grandchallenges.org/grant-opportunities',
      'Look for a research call that matches your health question.',
      'Read the exact scope and eligible regions before drafting a proposal.', 'Explore grant calls', 'health'],
    ['MIT Solve', 'Global challenges', 'https://solve.mit.edu/how-to-apply',
      'Compare your idea with challenges seeking technology-based solutions.',
      'Review the relevant challenge and decide what evidence you can provide for its judging criteria.', 'See how to apply'],
    ['Echoing Green', 'Founder fellowship', 'https://echoinggreen.org/fellowship/',
      'Explore a fellowship for founders leading early-stage social change work.',
      'Check founder eligibility, time commitment and the next application cycle.', 'Review the fellowship'],
    ['Grants.gov', 'US federal funding', 'https://simpler.grants.gov/search',
      'Search US federal opportunities by keyword, agency and applicant type.',
      'Check the geographic scope and eligibility of each call before registering.', 'Search grants'],
  ],
  partner: [
    ['Digital Promise', 'School network', 'https://digitalpromise.org/programs/league-of-innovative-schools/current-league-members/',
      'Identify a school district that could help you test a teaching approach.',
      'Find a district with a related priority and ask its learning lead about one small pilot.', 'Browse league members', 'education'],
    ['EdTech Hub', 'Research network', 'https://edtechhub.org/our-team/',
      'Find researchers working on education technology and implementation.',
      'Look for a researcher with relevant regional experience. Ask for feedback on a specific research question.', 'Explore the team', 'education'],
    ['Climatebase', 'Climate directory', 'https://climatebase.org/organizations',
      'Find organizations working on a related climate challenge.',
      'Look for a partner with a complementary technology or an existing community program.', 'Find organizations', 'environment'],
    ['The Global Fund', 'Health partnerships', 'https://www.theglobalfund.org/en/about-the-global-fund/partnerships/',
      'Explore organizations involved in HIV, tuberculosis or malaria programs.',
      'Check whether one of these health programs overlaps with your work and look for a local implementer.', 'Explore partnerships', 'health'],
    ['Ashoka', 'Social entrepreneurs', 'https://www.ashoka.org/en-us/fellow-directory',
      'Look for founders who have tackled a similar problem in your region.',
      'Search the fellow directory by field or geography. Ask for advice on one specific challenge.', 'Search the directory'],
    ['Impact Hub', 'Local networks', 'https://impacthub.net/',
      'Find a local community of social entrepreneurs and potential pilot partners.',
      'Identify a nearby hub and ask about an introduction to a relevant member.', 'Explore the network'],
    ['UN Partner Portal', 'Civil society partnerships', 'https://www.unpartnerportal.org/landing/opportunities/',
      'Explore partnership opportunities for civil society organizations.',
      'Check country, sector, eligibility and closing date before preparing a concept note.', 'View opportunities'],
  ],
};

export function guides(lane: Lane, solution?: Solution): Lead[] {
  if (lane === 'reach') return [];
  const focus = [solution?.solutionArea, solution?.category, ...(solution?.sdgs || []), solution?.title].map(plain).join(' ');
  const description = summary(solution);
  const weight = (topic: Topic) => topics[topic].test(focus) ? 2 : topics[topic].test(description) ? 1 : 0;
  return directory[lane].map(([name, kind, url, why, next, linkLabel, ...tags]) => ({
    lead: { source: 'guide' as const, lane, id: url, name, kind, url, why, next, linkLabel },
    rank: tags.length ? Math.max(...tags.map(weight)) : 0.5,
  })).filter(item => item.rank).sort((a, b) => b.rank - a.rank).map(item => item.lead);
}
