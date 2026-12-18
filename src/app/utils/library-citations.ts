/**
 * Citations of the Solutions Library in AI replies.
 *
 * The server checks every citation against the entries it offered the model
 * and renumbers them [L1], [L2]… in reading order. It saves the matching
 * entries on the reply as `librarySources`. This file turns the tags into
 * small numbered links and keeps them out of copied or inserted text.
 */

export interface LibrarySource {
  /** The number in the reply's [Ln] tags. */
  n: number;
  id: string;
  title: string;
  section?: string;
  collection: string;
  collectionName: string;
  /** Our page for the entry (the report or the reading guide). */
  url: string;
  /** The publisher's own page, when the entry comes from another library. */
  originalUrl?: string;
}

/** One tag or a run of them: [L1], [L1, L3], [L2][L4]. */
const TAG_RUN = /(?:\s?\[\s*L\s*\d+(?:\s*[,;]\s*L?\s*\d+)*\s*\])+/gi;
const TAG_NUMBERS = /\d+/g;

function safeUrl(value: unknown): string {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/** Keeps only well-formed entries with https links; anything else is dropped. */
export function sanitizeLibrarySources(raw: unknown): LibrarySource[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LibrarySource[] = [];
  for (const item of raw) {
    const n = Number(item?.n);
    const url = safeUrl(item?.url);
    const title = String(item?.title || '').trim();
    if (!Number.isInteger(n) || n < 1 || !url || !title) continue;
    const originalUrl = safeUrl(item?.originalUrl);
    out.push({
      n,
      id: String(item?.id || ''),
      title: title.slice(0, 200),
      ...(item?.section ? { section: String(item.section).slice(0, 160) } : {}),
      collection: String(item?.collection || ''),
      collectionName: String(item?.collectionName || 'Solutions Library').slice(0, 80),
      url,
      ...(originalUrl ? { originalUrl } : {}),
    });
  }
  return out.length ? out.sort((a, b) => a.n - b.n) : undefined;
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Removes citation tags, for copying or inserting a reply as plain prose. */
export function stripLibraryTags(text: string): string {
  return String(text || '').replace(TAG_RUN, '');
}

export interface ProtectedCitations {
  /** The text with each tag run replaced by a marker that formatting leaves alone. */
  text: string;
  /** Puts the numbered links where the markers are, once the text is HTML. */
  restore: (html: string) => string;
}

const MARK = '\u0007';

/**
 * Swaps tag runs for markers before Markdown is formatted (so a tag next to
 * a Markdown link cannot be misread as part of it), then swaps the markers
 * for links. Tags with no matching entry are dropped.
 */
export function protectLibraryCitations(text: string, sources?: LibrarySource[]): ProtectedCitations {
  const byNumber = new Map((sources || []).map((s) => [s.n, s]));
  const runs: string[] = [];
  const marked = String(text || '').replace(TAG_RUN, (run) => {
    const seen = new Set<number>();
    const links = (run.match(TAG_NUMBERS) || [])
      .map(Number)
      .filter((n) => !seen.has(n) && seen.add(n) && byNumber.has(n))
      .map((n) => {
        const s = byNumber.get(n)!;
        const label = `${s.collectionName}: ${s.title}${s.section ? ` — ${s.section}` : ''}`;
        return `<a class="lib-cite" href="${escapeAttr(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(label)}" aria-label="Solutions Library source ${n}">${n}</a>`;
      });
    runs.push(links.length ? `<sup class="lib-cites">${links.join('')}</sup>` : '');
    return `${MARK}${runs.length - 1}${MARK}`;
  });
  return {
    text: marked,
    restore: (html: string) =>
      html.replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_m, k) => runs[Number(k)] ?? ''),
  };
}

/**
 * For the playground editor: tags become plain numbers in brackets and the
 * cited entries are listed as links under the text.
 */
export function libraryTextForEditor(text: string, sources?: LibrarySource[]): string {
  const list = sources || [];
  const known = new Set(list.map((s) => s.n));
  const body = String(text || '').replace(TAG_RUN, (run) => {
    const ns = Array.from(new Set((run.match(TAG_NUMBERS) || []).map(Number))).filter((n) => known.has(n));
    return ns.length ? ` [${ns.join(', ')}]` : '';
  });
  if (!list.length) return body;
  const lines = list.map(
    (s) => `${s.n}. [${`${s.title}${s.section ? ` — ${s.section}` : ''}`.replace(/[[\]]/g, '')}](${s.url}) (${s.collectionName})`
  );
  return `${body.trimEnd()}\n\nFrom the Solutions Library:\n${lines.join('\n')}`;
}
