import { createHash } from 'node:crypto';
import { hasApprovedCurrentModerationVersion } from './solution-moderation-core';
import { BriefHistoryItem, BRIEF_HISTORY_WINDOW_MS, sdgNumbers } from './brief-personalization';
import { projectLocation, countryCodes } from './brief-geography';

export const featureUrl = (id: string) => 'https://globalsolutionlab.com/solution-view/' + encodeURIComponent(id);

// Check the stored moderation projection during scheduling. The worker checks
// the full document and recomputes its content hash immediately before delivery.
export function publicFeature(s: any, fullDocument = false): boolean {
  if (typeof s?.title !== 'string' || !s.title.trim() || s.isPrivate || s.communityVisibility === 'private' ||
      s.statusForPublication !== 'approved') return false;
  if (fullDocument || s.moderationLegacyExempt) return hasApprovedCurrentModerationVersion(s);
  return s.moderation?.status === 'approved' && !!s.moderation.contentHash &&
    s.moderation.contentHash === s.moderation.approvedContentHash;
}

function terms(value: unknown): string[] {
  return String(value || '').toLowerCase().match(/[\p{L}]{4,}/gu) || [];
}

export function chooseFeature(pool: any[], user: any, editionKey: string, history: BriefHistoryItem[], now = Date.now()) {
  const seen = new Set(history.filter(h => h.kind === 'feature' && h.sentAt >= now - BRIEF_HISTORY_WINDOW_MS).map(h => h.url));
  const goal = sdgNumbers([user.weeklyDiscoveryGoal])[0];
  const interests = new Set(goal ? [goal] : [...sdgNumbers(user.sdgsSelected), ...sdgNumbers(user.solutionEnvironment?.sdgInterested)]);
  const focus = new Set(terms(user.solutionEnvironment?.focus));
  const locations = countryCodes(String(user.location || ''));
  return pool.flatMap(s => {
    if (!s.solutionId || seen.has(featureUrl(s.solutionId)) || !publicFeature(s)) return [];
    const shared = sdgNumbers(s.sdgs).filter(id => interests.has(id));
    // An explicit goal is a constraint. Automatic interests are preferences.
    if (goal && !shared.length) return [];
    const words = terms([s.title, s.solutionArea].join(' ')).filter(t => focus.has(t));
    const local = countryCodes(projectLocation(s)).some(code => locations.includes(code));
    const recruiting = s.broadcastStatus === 'active';
    const score = new Set(shared).size * 10 + Math.min(new Set(words).size, 3) * 5 +
      (recruiting ? 4 : 0) + (local ? 2 : 0);
    // Stable on retries, distributed across equally strong teams and readers.
    const tie = createHash('sha256').update([editionKey, user.email, s.solutionId].join('|')).digest('hex');
    return [{solution: s, score, tie, shared, recruiting}];
  }).sort((a,b) => b.score - a.score || a.tie.localeCompare(b.tie))[0];
}
