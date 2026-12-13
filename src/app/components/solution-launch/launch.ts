import { Solution } from '../../models/solution';
import { User } from '../../models/user';
import { communityShareUrl } from '../../utils/solution-share';

export const sections = {
  publish: { label: 'Publish', title: 'Where to publish', singular: 'Publication', action: 'Draft a pitch', intro: 'Find an audience for your story.', search: 'Find publications' },
  fund: { label: 'Funding', title: 'Funding opportunities', singular: 'Funding', action: 'Draft an inquiry', intro: 'Look for grants, challenges and funding programs.', search: 'Find funding' },
  partner: { label: 'Partners', title: 'Potential partners', singular: 'Partner', action: 'Propose a partnership', intro: 'Find organizations to test or deliver your idea with.', search: 'Find partners' },
  reach: { label: 'People', title: 'Find people', singular: 'Person', action: 'Write an invitation', intro: 'Look up someone in the Lab or find experts beyond it.', search: 'Find experts' },
} as const;

export type Lane = keyof typeof sections;
export const lanes = Object.keys(sections) as Lane[];
export const stages = ['Saved', 'Contacted', 'Submitted', 'Replied', 'Closed'] as const;
export type Stage = typeof stages[number];
export interface Lead {
  id: string;
  lane: Lane;
  name: string;
  kind: string;
  source: 'guide' | 'search' | 'member' | 'manual';
  url?: string;
  email?: string;
  uid?: string;
  why: string;
  fit?: string;
  next?: string;
  eligibility?: string;
  contact?: string;
  deadline?: string;
  location?: string;
  linkLabel?: string;
}
export interface Letter { subject: string; body: string; to?: string; }
export interface Entry {
  lead: Lead;
  stage: Stage;
  notes: string;
  followUp: string;
  draft?: Letter;
}
export interface Notebook {
  entries: Entry[];
  article?: Letter;
}
export const freshEntry = (lead: Lead): Entry => ({ lead, stage: 'Saved', notes: '', followUp: '' });
export const isDue = (e: Entry, today: string) => e.stage !== 'Closed' && !!e.followUp && e.followUp <= today;
export const dateKey = (date: Date) => [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');

// Leave rolling cycles, ambiguous numeric dates and free-form deadlines as written.
export function deadlinePassed(value?: string, today = dateKey(new Date())) {
  const raw = value?.trim() || '';
  if (!/^(?:\d{4}-\d{2}-\d{2}|[a-z]+ \d{1,2},? \d{4}|\d{1,2} [a-z]+ \d{4})$/i.test(raw)) return false;
  const time = Date.parse(raw + (/^\d{4}-/.test(raw) ? 'T00:00:00' : ''));
  return Number.isFinite(time) && dateKey(new Date(time)) < today;
}

export function plain(input?: string): string {
  return String(input || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}
export function summary(solution?: Solution): string {
  const text = plain(solution?.description) || plain(solution?.preview) || plain(solution?.recruitmentProfile?.challengeDescription) || plain(solution?.content);
  if (text.length <= 540) return text;
  const excerpt = text.slice(0, 538);
  const end = excerpt.lastIndexOf('. ');
  return end > 180 ? excerpt.slice(0, end + 1) : excerpt.replace(/\s+\S*$/, '') + '…';
}
export function publicLink(solution: Solution | undefined, id: string): string {
  if (!id || !solution || solution.communityVisibility === 'private' || solution.isPrivate === true ||
      solution.feedEligible !== true || !(solution.isPrivate === false || solution.communityVisibility === 'community')) return '';
  return communityShareUrl(solution.feedStatus === 'submitted' ? '/solution-view' : '/solution-preview', id);
}
export function webUrl(raw?: string): string {
  try {
    const url = new URL((raw || '').trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
    const tracking: string[] = [];
    url.searchParams.forEach((_, p) => { if (/^(utm_|fbclid|gclid)/i.test(p)) tracking.push(p); });
    tracking.forEach(p => url.searchParams.delete(p));
    return url.href;
  } catch { return ''; }
}
export function emailAddress(raw?: string): string {
  const value = String(raw || '').trim();
  return /^[a-z0-9._+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) ? value : '';
}
export const fullName = (user?: User | null) => [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
export function memberLead(user: User): Lead {
  return {
    lane: 'reach', id: user.uid || user.email || '', source: 'member', name: fullName(user) || user.email || 'Lab member',
    kind: 'Lab member', uid: user.uid, email: emailAddress(user.email),
    location: user.location, why: plain(user.profileCredential) || plain(user.profileDescription).slice(0, 200),
    next: 'Tell them what you’re working on and ask for one specific contribution.',
  };
}

export function leadKey(lead: Lead): string {
  const url = webUrl(lead.url);
  const key = lead.email?.toLowerCase() || (url && url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) || lead.id;
  return lead.lane + ':' + key;
}
export function uniqueLeads<T extends Lead>(leads: T[]): T[] {
  const seen = new Set<string>();
  return leads.filter(lead => {
    const key = leadKey(lead);
    const id = [lead.lane, lead.source, lead.id].join(':');
    if (seen.has(key) || seen.has(id)) return false;
    seen.add(key);
    seen.add(id);
    return true;
  });
}

export function startLetter(title: string, description: string, user: User | null, lead?: Lead): Letter {
  const name = fullName(user);
  const story = description || '[Describe the problem, the people it affects and your proposed solution.]';
  if (!lead) {
    return {
      subject: title,
      body: [name && 'By ' + name, story, 'How it works\n[Walk readers through one concrete example.]',
        'What we need to learn\n[Describe what you’ve tested, any evidence, and one open question.]',
        'How to help\n[Name the people or support you need and give readers a way to get in touch.]'].filter(Boolean).join('\n\n'),
    };
  }
  const person = lead.name.split(' ')[0];
  const letters: Record<Lane, [string, string, string]> = {
    publish: ['Story idea for ' + lead.name + ' — ' + title,
      'I’d like to pitch a piece about ' + title + ' for your readers.',
      'I’d like to walk readers through the problem, show how the approach works and explain where we still need evidence. Would a short outline be useful to your editors?'],
    fund: ['Funding eligibility for ' + title, 'I’m exploring support for ' + title + ' through ' + lead.name + '.',
      'Before preparing an application, could you tell me whether this work fits your current priorities? I’d particularly appreciate guidance on eligibility, the next deadline and what evidence you look for.'],
    partner: ['A pilot with ' + lead.name + ' — ' + title, 'I’m working on ' + title + ' and would like to explore a small pilot with ' + lead.name + '.',
      'Could we compare notes on the people you serve and what would make a pilot useful to them? I’d be glad to send a one-page outline for your feedback.'],
    reach: ['Would you join us on ' + title + '?', 'I’m developing ' + title + ' at Global Solutions Lab.',
      'Would you have 15 minutes to look at the idea together? I’d love your perspective on what to test first and whether you’d like to help shape the next version.'],
  };
  const [subject, intro, ask] = letters[lead.lane];
  const greeting = lead.lane === 'reach' ? 'Hi ' + person : 'Hello ' + lead.name + ' team';
  return { subject, to: emailAddress(lead.email), body: [greeting + ',', intro, story, ask, 'Thank you,\n' + (name || '[Your name]')].join('\n\n') };
}

export function csv(entries: Entry[]): string {
  const rows = entries.map(({lead, stage, followUp, notes, draft}) => [lead.name, sections[lead.lane].label, webUrl(lead.url),
    emailAddress(draft?.to || lead.email), stage, followUp, lead.deadline, notes]);
  return [['Name','Category','Website','Email','Status','Follow-up','Deadline','Notes'], ...rows]
    .map(row => row.map(value => {
      const cell = String(value || '');
      return '"' + (/^\s*[=+@-]/.test(cell) ? "'" : '') + cell.replace(/"/g, '""') + '"';
    }).join(',')).join('\r\n');
}

export function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], {type: type + ';charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
