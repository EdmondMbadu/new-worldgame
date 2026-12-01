// The brief: what the visitor has chosen, as plain sentences, plus the same
// content mapped onto the Global Solutions Lab starter's questions
// (see src/app/community-starter/starter-model.ts for the field ids).
import { needById } from '../needs.js';
import { t, headline, perLine, paceLine, goalSentence, measureLine, fmt, cap, lower, baseOf, lackVerb } from './words.js';

/**
 * ctx: { place, country, needId, f (story.feel), fut (story.future), strategy, own, witness, line, source, thisYear }
 *   place    "Kinshasa, DR Congo" or "DR Congo"
 *   country  "DR Congo"
 */
export function buildBrief(ctx) {
  const { place, country, needId, f, fut, strategy, own, witness, line, source, thisYear } = ctx;
  const need = needById[needId];
  const a = f.a;
  const words = t.needs[needId];
  const h = headline(needId, a, line, country);
  const fact = h.big ? `${h.big} people in ${country} ${h.rest.replace(`in ${country} `, '')}` : `In ${country}, ${lower(h.rest)}`;
  const cite = `(World Bank, ${a.year})`;
  const [pace1, pace2] = paceLine(a, thisYear);
  const goal = `${goalSentence(needId, place)} by ${fut.target}.`;
  const m = measureLine(needId, a, line);

  const scale = [];
  if (fut.perYear != null) scale.push(`That means reaching about ${fmt.round(fut.perYear)} people a year, or ${fmt.round(fut.perDay)} every day, before counting population growth.`);
  if (fut.times != null && fut.times > 1.05) scale.push(`It is about ${fmt.num(fut.times, 1)} times the pace of the last ten years.`);
  else if (fut.beatsPace) scale.push(`Today’s pace already gets there by ${fut.arrival}; the work is keeping it on track.`);
  else if (fut.pace != null && fut.pace < -0.01) scale.push('Today the gap is growing, so the trend has to turn around first.');

  const way = strategy
    ? `${strategy.title}. ${strategy.what} It has worked before: ${lower(strategy.worked)}`
    : own ? own.trim() : '';
  const peer = f.peers[0];
  const done = peer ? `${peer.name} stood where ${country} stands now in ${peer.fromYear} and ${peer.reached ? `reached the goal in ${peer.toYear}` : `had climbed to ${peer.toLabel} by ${peer.toYear}`}: ${peer.years} years.` : '';

  const title = `${words.name} for everyone in ${place}, by ${fut.target}.`;
  const sections = [
    { h: 'The problem', body: `${fact} ${cite}.${f.perCount != null ? ` ${perLine(f, country)}` : ''}`, quote: witness?.trim() || '' },
    { h: 'If nothing changes', body: `${pace1} ${pace2}`.trim() },
    { h: 'The preferred state', body: `${goal} ${scale.join(' ')}`.trim() },
    { h: 'How we will know', body: `Today ${m.now} (${a.year}). Met at ${m.goal}.` },
    ...(way ? [{ h: 'The way in', body: way }] : []),
    ...(done ? [{ h: 'It has been done', body: done }] : []),
  ];

  // Mapped onto the starter. Every line is either the visitor's own words or a sourced figure.
  const answers = {
    problem: `${place !== country ? `${place}: ` : ''}${fact} ${cite}.`,
    context: `${place}.${f.perCount != null ? ` Across ${country}, ${f.perCount} of every ${f.per.toLocaleString('en-US')} ${needId === 'survival' ? 'children' : baseOf(needId)} ${lackVerb(needId, line)}.` : ''}${place !== country ? ` These figures are for all of ${country}; the World Bank does not publish them by city.` : ''}`,
    ...(witness?.trim() ? { symptoms: witness.trim() } : {}),
    scope: [`${cap(m.now)} in ${country} (${a.year}).`, f.then && f.then.delta > 0 ? `In ${f.then.year}, ${fmt.people(f.then.people)} people lacked it; ${fmt.people(f.then.delta)} more do now.` : '', f.world ? `Worldwide, ${fmt.people(f.world.people)} people ${typeof words.lack === 'function' ? words.lack(line) : words.lack || 'lack it'} (${f.world.year}).` : '', source].filter(Boolean).join(' '),
    inaction: `${pace1} ${pace2}`.trim(),
    future: goal,
    measure: `The World Bank indicator rises from ${m.now} (${a.year}) to ${m.goal} by ${fut.target}.${fut.needed > 0 ? ` That is about ${fmt.num(fut.needed, 1)} ${need.kind === 'rate' ? 'deaths per 1,000 fewer' : 'percentage points'} a year.` : ''}`,
    ...(way ? { approach: strategy ? `${strategy.title}. ${strategy.what} Precedent: ${strategy.worked}${own?.trim() ? `\n\nMy own idea: ${own.trim()}` : ''}` : own.trim() } : {}),
  };

  const text = [title, '', ...sections.flatMap((s) => [s.h.toUpperCase(), s.body, ...(s.quote ? [`“${s.quote}”`] : []), '']), source].join('\n');
  return { title, sections, answers, text };
}
