import { copyTextAlignment, preserveTextFormatting } from '../../utils/solution-text-format';

export interface ReaderHeading { id: string; title: string; kind: string; }
export interface ReaderContent { html: string; headings: ReaderHeading[]; anchors?: { key: string; id: string }[]; minutes: number; hasContent: boolean; }

export const READER_METHOD = [
  { kind: 'problem', label: 'Problem' }, { kind: 'preferred', label: 'Preferred state' },
  { kind: 'strategy', label: 'Strategy' }, { kind: 'cost', label: 'Resources & cost' },
  { kind: 'implementation', label: 'Implementation' }, { kind: 'impact', label: 'Impact' },
];

export function headingKind(title: string): string {
  const t = title.toLowerCase();
  if (/summary|in brief|résumé/.test(t)) return 'summary';
  if (/cost|budget|resources|coût/.test(t)) return 'cost';
  if (/strategy|our plan|strategic plan|stratégie/.test(t)) return 'strategy';
  if (/world look like.*solved/.test(t)) return 'preferred';
  if (/problem|present state|problème/.test(t)) return 'problem';
  if (/preferred state|ideal state|état souhaité/.test(t)) return 'preferred';
  if (/action plan|implementation|next .{0,8}months|mise en œuvre/.test(t)) return 'implementation';
  if (/impact|evaluation|success|évaluation/.test(t)) return 'impact';
  return 'other';
}

/** Local presentation only. Parsing stays in an inert template. Angular must
 * sanitize the resulting HTML binding; never use bypassSecurityTrustHtml. */
export function prepareReaderContent(input: string, document: Document): ReaderContent {
  const template = document.createElement('template');
  template.innerHTML = input || '';
  const root = template.content;
  preserveTextFormatting(root);
  // Angular strips id attributes. Carry targets separately, then restore only
  // these inert IDs on the sanitized DOM, without bypassing HTML sanitization.
  const anchors: { key: string; id: string }[] = [];
  for (const element of Array.from(root.querySelectorAll('[id]'))) {
    const key = `reader-original-${anchors.length}`;
    const anchor = document.createElement('span');
    anchor.className = `reader-anchor ${key}`; element.prepend(anchor);
    anchors.push({key, id: element.id});
  }
  const text = (el: Node) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const paragraphs = Array.from(root.querySelectorAll('p'));
  const lengths = paragraphs.map(p => text(p).length).filter(Boolean).sort((a, b) => a - b);
  // PDF imports have hundreds of short, span-wrapped lines. Do not reflow
  // ordinary authored paragraphs, poetry, tables, or structured editor HTML.
  const reportTitles = paragraphs.filter(p => p.querySelector('strong,b') && headingKind(text(p)) !== 'other').length;
  const legacy = reportTitles >= 2 && paragraphs.length >= 20 && lengths[Math.floor(lengths.length / 2)] <= 140
    && paragraphs.filter(p => p.children.length === 1 &&
      p.firstElementChild?.matches('span:not(.text-tiny, .text-small, .text-big, .text-huge, [class*="text-["], [class*="font-gsl-"])')).length / paragraphs.length > .7;

  for (const p of paragraphs) {
    if (p.closest('table,blockquote,li,pre')) continue;
    const value = text(p);
    const bold = Array.from(p.querySelectorAll('strong,b'));
    const allBold = bold.length > 0 && bold.map(text).join(' ').replace(/\s/g, '') === value.replace(/\s/g, '');
    if (!allBold || value.length < 4 || value.length > 130 || p.querySelector('img,table,br')) continue;
    if (/^(right view|back view|item\b|total\b|grand total|quantity\b|and others\b)|\bUSD\b|picture$/i.test(value)
      || /[:;,.]$/.test(value) || !/[a-zÀ-ž]/i.test(value) || /\d[, ]\s*\d{3}$/.test(value)) continue;
    const heading = document.createElement(headingKind(value) === 'other' || /^\d+[.)]/.test(value) ? 'h3' : 'h2');
    if (p.id) heading.id = p.id;
    copyTextAlignment(p, heading);
    heading.append(...Array.from(p.childNodes));
    p.replaceWith(heading);
  }
  for (const h1 of Array.from(root.querySelectorAll('h1'))) {
    const h2 = document.createElement('h2');
    copyTextAlignment(h1, h2);
    h2.id = h1.id; h2.append(...Array.from(h1.childNodes)); h1.replaceWith(h2);
  }

  if (legacy) {
    // Join only clear continuation lines, keeping punctuation, inline markup,
    // numeric lines and intentional section boundaries intact.
    for (const p of Array.from(root.querySelectorAll('p'))) {
      if (p.closest('table,blockquote,li,pre')) continue;
      const previous = p.previousElementSibling;
      if (!previous || previous.tagName !== 'P' || p.querySelector('img,br,table') || previous.querySelector('img,br,table')) continue;
      const a = text(previous), b = text(p);
      if (!a || !b || /[.!?:;]$/.test(a) || /^(?:[•▪❖]|\(?\d+[.)]|\d+$|By\s|https?:)/i.test(b)
        || /^\(?\d+[.)]/.test(a) || p.querySelector('strong,b') || previous.querySelector('strong,b')
        || /^\d+$/.test(a) || a.length > 1800) continue;
      previous.append(document.createTextNode(' '), ...Array.from(p.childNodes)); p.remove();
    }
  }

  // Preserve existing anchor targets, but use our own stable, collision-free
  // IDs for contents links (including duplicate headings).
  const headings: ReaderHeading[] = [];
  const usedIds = new Set(Array.from(root.querySelectorAll('[id]')).map(el => el.id));
  let sequence = 0;
  const candidates = root.querySelectorAll(root.querySelector('h2') ? 'h2' : 'h3');
  Array.from(candidates).forEach(node => {
    const title = text(node); if (!title) return;
    let id: string;
    do { id = `report-section-${++sequence}`; } while (usedIds.has(id));
    usedIds.add(id);
    const key = `reader-generated-${sequence}`;
    const anchor = document.createElement('span'); anchor.id = id; anchor.className = `reader-anchor ${key}`;
    anchors.push({key, id});
    node.prepend(anchor);
    headings.push({ id, title, kind: headingKind(title) });
  });

  const summary = Array.from(root.querySelectorAll('h2')).find(h => headingKind(text(h)) === 'summary');
  if (summary) {
    const box = document.createElement('section'); box.className = 'reader-brief';
    summary.before(box); let node: ChildNode | null = summary;
    while (node && (node === summary || !/^H[12]$/.test(node.nodeName))) {
      const next: ChildNode | null = node.nextSibling; box.append(node); node = next;
    }
  }
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const wrap = document.createElement('div'); wrap.className = 'reader-table';
    wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'Report table; scroll horizontally for more columns');
    table.before(wrap); wrap.append(table);
  }
  for (const img of Array.from(root.querySelectorAll('img'))) {
    img.loading = 'lazy'; img.decoding = 'async';
    if (!img.hasAttribute('alt')) img.alt = '';
    if (!img.hasAttribute('width') && !img.hasAttribute('height')) {
      img.width = 960; img.height = 640; img.classList.add('reader-image-reserved');
    }
  }
  for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'))) a.rel = 'noopener noreferrer';
  const words = text(root).split(/\s+/).filter(Boolean).length;
  return { html: template.innerHTML, headings, anchors, minutes: Math.max(1, Math.ceil(words / 220)), hasContent: Boolean(text(root) || root.querySelector('img,video,audio,table')) };
}

export function safeReturnPath(value: unknown): string {
  const path = typeof value === 'string' ? value.trim() : '';
  return /^\/(?!\/)/.test(path) && !/[\\\u0000-\u001f]/.test(path) ? path : '/home';
}

export function solutionParticipantEmails(participants: unknown): string[] {
  if (!participants || typeof participants !== 'object') return [];
  return [...new Set(Object.values(participants).map(value => {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') return Object.values(value).find(v => typeof v === 'string' && v.includes('@'));
    return '';
  }).filter((value): value is string => typeof value === 'string' && value.includes('@')).map(v => v.trim().toLowerCase()))];
}
