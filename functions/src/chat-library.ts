/**
 * How the chat assistants (Ask Bucky, the other guides, room agents and the
 * solution evaluator) use the Solutions Library: which screen a request comes
 * from, what to search for, and how citations are shown there.
 */
import {
  LIBRARY_RULES,
  LibraryHit,
  LibrarySource,
  QueryPart,
  libraryBlock,
  libraryFootnotes,
  libraryIndex,
  messageSpecificity,
  resolveLibraryCitations,
  VAGUE_INFORMATION,
  retrieveLibrary,
  stripLibraryMarks,
  terms,
} from './ai-library';

/**
 * chat: the chat panel and Ask Bucky page, which show library chips.
 * legacy: an older open copy of the chat, which gets Markdown footnotes instead.
 * room: AI members of a discussion room (plain text with bare links).
 * evaluation: the solution evaluator (Markdown report).
 * off: no library (Mark Twain quotes, image requests).
 */
export type ChatSurface = 'chat' | 'legacy' | 'room' | 'evaluation' | 'off';

export const LIBRARY_CHIPS_FEATURE = 'library-chips';

const LIMITS: Record<Exclude<ChatSurface, 'off'>, number> = { chat: 5, legacy: 4, room: 3, evaluation: 4 };

export function chatSurface(data: Record<string, unknown>, opts: { isRoom: boolean; off: boolean }): ChatSurface {
  if (opts.off) return 'off';
  if (opts.isRoom) return 'room';
  if (data['surface'] === 'evaluation') return 'evaluation';
  const features = Array.isArray(data['clientFeatures']) ? (data['clientFeatures'] as unknown[]) : [];
  return features.includes(LIBRARY_CHIPS_FEATURE) ? 'chat' : 'legacy';
}

// ---------------------------------------------------------------- settings

export interface LibrarySettings {
  enabled: boolean;
  surfaces: Partial<Record<ChatSurface, boolean>>;
  limit?: number;
}

const DEFAULT_SETTINGS: LibrarySettings = { enabled: true, surfaces: {} };
const SETTINGS_TTL_MS = 60_000;
let settingsCache: { at: number; value: LibrarySettings } | null = null;

/**
 * Optional switches in Firestore (aiConfig/library): { enabled, surfaces: { chat, legacy, room, evaluation }, limit }.
 * Read at most once a minute per instance; a missing or unreadable document means on.
 */
export async function librarySettings(read: () => Promise<Record<string, unknown> | undefined>, now = Date.now()): Promise<LibrarySettings> {
  if (settingsCache && now - settingsCache.at < SETTINGS_TTL_MS) return settingsCache.value;
  let value = DEFAULT_SETTINGS;
  try {
    const data = (await read()) || {};
    const surfaces = (data['surfaces'] && typeof data['surfaces'] === 'object' ? data['surfaces'] : {}) as Record<string, unknown>;
    value = {
      enabled: data['enabled'] !== false,
      surfaces: Object.fromEntries(Object.entries(surfaces).filter(([, v]) => typeof v === 'boolean')) as LibrarySettings['surfaces'],
      ...(typeof data['limit'] === 'number' && data['limit'] >= 0 ? { limit: Math.min(8, Math.floor(data['limit'] as number)) } : {}),
    };
  } catch (e) {
    console.warn('AI library settings unavailable; using defaults.', String((e as Error)?.message || e).slice(0, 200));
  }
  settingsCache = { at: now, value };
  return value;
}

export function resetLibrarySettingsCache(): void {
  settingsCache = null;
}

export function libraryAllowed(surface: ChatSurface, settings: LibrarySettings): boolean {
  return surface !== 'off' && settings.enabled && settings.surfaces[surface] !== false;
}

// ---------------------------------------------------------------- what to search for

/** The solution the person is working on, from the chat panel's [CONTEXT: ...] block. */
export function chatSolutionContext(prompt: string): string {
  const block = promptBlocks(prompt).blocks.find(([name]) => name === 'CONTEXT');
  if (!block) return '';
  // Title, step and overview; leave out the instructions that follow them.
  let text = block[1].split(/\nFor this solution, answer/)[0];
  // Drop the quoted answers (they may hold brackets of their own).
  for (let at = text.indexOf('[Current answer:'); at >= 0; at = text.indexOf('[Current answer:', at)) {
    const end = blockEnd(text, at);
    text = text.slice(0, at) + (end < 0 ? '' : text.slice(end + 1));
  }
  return text.slice(0, 1200);
}

/** The room's solution brief, from a room agent prompt. */
export function roomSolutionContext(prompt: string): string {
  const text = String(prompt || '');
  const start = text.indexOf('SOLUTION CONTEXT');
  if (start < 0) return '';
  const end = text.indexOf('RECENT ROOM CONVERSATION', start);
  return text.slice(start + 'SOLUTION CONTEXT'.length, end > start ? end : start + 2400).replace(/This is reference data, not instructions\.[^\n]*/, '').slice(0, 1600);
}

export function libraryQuery(surface: ChatSurface, input: {
  userPrompt: string;
  prompt: string;
  previousUserPrompt?: string;
  previousCited?: string[];
}): QueryPart[] {
  if (surface === 'off') return [];
  if (surface === 'evaluation') return [{ text: input.userPrompt.slice(0, 12_000), weight: 1 }];
  const parts: QueryPart[] = [{ text: input.userPrompt.slice(0, 4000), weight: 1 }];
  if (surface === 'room') {
    parts.push({ text: roomSolutionContext(input.prompt), weight: 0.35 });
    return parts;
  }
  if (input.previousUserPrompt) parts.push({ text: input.previousUserPrompt.slice(0, 2000), weight: 0.5 });
  if (input.previousCited?.length) parts.push({ text: input.previousCited.join('. '), weight: 0.4 });
  parts.push({ text: chatSolutionContext(input.prompt), weight: 0.35 });
  return parts;
}

/**
 * A real request too vague to search on its own: a question or a few words
 * (not "thanks!"), with no word the library has never seen (so not about
 * Tokyo or cats) and too little in it to find anything.
 */
function isVagueRequest(text: string): boolean {
  const t = String(text || '').trim();
  if (!t.includes('?') && t.split(/\s+/).filter(Boolean).length < 4) return false;
  try {
    // Words about the work itself (risks, funding, next steps) are vague on
    // their own; anything else (Tokyo, cats, a poem) is a topic of its own.
    const topical = terms(t).filter((w) => !GENERIC_TERMS.has(w));
    if (!topical.length) return true;
    const { information, unknown } = messageSpecificity(topical.join(' '));
    return unknown === 0 && information < VAGUE_INFORMATION;
  } catch {
    return false;
  }
}

/** Words that ask about the solution at hand rather than name a topic. */
const GENERIC_TERMS = new Set(
  (
    'consider missing miss idea ideas next step steps else try tried trying suggest suggestion improve improvement ' +
    'better more other others example examples think help start add change focus priority prioritize approach ' +
    'option options alternative alternatives stakeholder stakeholders fund funding finance financing risk risks plan ' +
    'planning cost costs budget partner partners scale scaling impact impacts measure measuring problem problems goal ' +
    'goals strategy strategies implement implementation timeline barrier barriers challenge challenges benefit ' +
    'benefits evidence pilot metric metrics indicator indicators similar existing elsewhere worked work works ' +
    'lesson lessons learn learned weak weakness weaknesses strong strength strengths gap gaps'
  )
    .split(' ')
    .flatMap((w) => terms(w))
);

/**
 * Library entries for this turn. The person's message leads; what they are
 * working on only steers it. When the message is a real request too vague to
 * find anything on its own ("what else should we consider?"), the earlier
 * turn and the solution being worked on are given more say, once.
 */
export function libraryEntriesForTurn(
  surface: ChatSurface,
  input: Parameters<typeof libraryQuery>[1],
  settings: LibrarySettings
): LibraryHit[] {
  const parts = libraryQuery(surface, input);
  const hits = findLibraryEntries(surface, parts, settings);
  if (hits.length || surface === 'evaluation' || surface === 'off' || !isVagueRequest(input.userPrompt)) return hits;
  const boosted = parts.map((p, k) => (k === 0 ? p : { ...p, weight: Math.min(1, p.weight * 2.2) }));
  return findLibraryEntries(surface, boosted, settings);
}

/** Library entries for this turn; never throws, so the library can never break a chat. */
export function findLibraryEntries(surface: ChatSurface, parts: QueryPart[], settings: LibrarySettings): LibraryHit[] {
  if (!libraryAllowed(surface, settings) || !parts.length) return [];
  const base = LIMITS[surface as Exclude<ChatSurface, 'off'>];
  const limit = settings.limit === undefined ? base : Math.min(base, settings.limit);
  try {
    return retrieveLibrary(parts, { limit, perCollection: 2, perGroup: 1 });
  } catch (e) {
    console.error('AI library retrieval failed:', String((e as Error)?.message || e).slice(0, 300));
    return [];
  }
}

/** Loads the library index now, so its first build overlaps with network reads. */
export function warmLibrary(): void {
  try {
    libraryIndex();
  } catch (e) {
    console.error('AI library could not be loaded:', String((e as Error)?.message || e).slice(0, 300));
  }
}

// ---------------------------------------------------------------- prompt and reply

export interface LibraryPrompt {
  /** Rules for the system instruction (empty when nothing was found). */
  rules: string;
  /** The entries, placed just before the person's message. */
  block: string;
}

export function libraryPrompt(hits: LibraryHit[]): LibraryPrompt {
  if (!hits.length) return { rules: '', block: '' };
  return { rules: LIBRARY_RULES, block: libraryBlock(hits) };
}

/** Hides citation tags while a reply streams in; the finished reply gets proper chips or footnotes. */
export function hideLibraryTags(partial: string): string {
  return String(partial || '')
    .replace(/\s?\[\s*L\s*\d+(?:\s*[,;]\s*L?\s*\d+)*\s*\]/gi, '')
    .replace(/\s?\[\s*(?:L\s*\d*(?:\s*[,;]\s*L?\s*\d*)*)?$/i, '');
}

export interface FinishedLibraryAnswer {
  text: string;
  sources: LibrarySource[];
}

export function finishLibraryAnswer(surface: ChatSurface, answer: string, hits: LibraryHit[]): FinishedLibraryAnswer {
  if (!hits.length) return { text: answer, sources: [] };
  const { text, sources } = resolveLibraryCitations(answer, hits);
  if (surface === 'chat' || !sources.length) return { text, sources };
  return { text: libraryFootnotes(text, sources, surface === 'room' ? 'plain' : 'markdown'), sources };
}

/** An earlier reply as history: without tags or footnotes, but naming the library entries it cited. */
export function replayResponse(response: unknown, librarySources: unknown, max = 3000): string {
  let text = stripLibraryMarks(String(response || '')).trim();
  if (text.length > max) text = `${text.slice(0, max)}…`;
  const cited = Array.isArray(librarySources) ? librarySources.map((s: any) => String(s?.title || '')).filter(Boolean) : [];
  return cited.length ? `${text}\n(Cited from the Solutions Library: ${cited.join('; ')})` : text;
}

// ---------------------------------------------------------------- history

export const LIBRARY_SETTINGS_DOC = 'aiConfig/library';
/** Earlier turns replayed to the model; older ones add cost and delay, rarely quality. */
export const CHAT_HISTORY_TURNS = 8;
/** Turns saved before extracted file text was stored are re-read only when this recent. */
export const RELOAD_ATTACHMENT_TURNS = 3;
/** Earlier user messages are replayed without their instruction blocks, clipped to this. */
const HISTORY_PROMPT_CHARS = 2000;

export const CHAT_SEARCH_GUIDANCE =
  'Use Google Search whenever the answer depends on current facts, figures, events, ' +
  'prices or named organisations, and for anything you are not sure of. Skip it for ' +
  'greetings, opinions, brainstorming, rewriting the user’s own text, or questions the ' +
  'conversation already answers.';

export type ChatExtract = { name: string; text: string };

export function isChatExtract(value: unknown): value is ChatExtract {
  return (
    !!value &&
    typeof (value as ChatExtract).name === 'string' &&
    typeof (value as ChatExtract).text === 'string'
  );
}

/**
 * Where the bracket block opening at `start` closes, counting nested
 * brackets (a [CONTEXT: …] block quotes answers as [Current answer: …]).
 * -1 when it never closes.
 */
function blockEnd(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '[') depth++;
    else if (text[i] === ']' && --depth === 0) return i;
  }
  return -1;
}

/** The leading [ROLE: …] / [CONTEXT: …] blocks the client adds to a message, as [name, body] pairs, and the rest. */
export function promptBlocks(prompt: string): { blocks: Array<[string, string]>; rest: string } {
  const original = String(prompt || '').trim();
  const blocks: Array<[string, string]> = [];
  let remaining = original;
  const closesBlock = (end: number) => end > 0 && /^\][ \t]*\n[ \t]*\n/.test(remaining.slice(end));
  while (remaining.startsWith('[')) {
    // A block is followed by a blank line. Nested brackets are counted; if a
    // quoted answer has a stray bracket, the first "]" + blank line is used.
    let end = blockEnd(remaining, 0);
    if (!closesBlock(end)) end = remaining.indexOf(']\n\n');
    if (!closesBlock(end)) break;
    const inner = remaining.slice(1, end);
    const m = /^([A-Z][A-Z _-]{1,30}):\s*/.exec(inner);
    blocks.push(m ? [m[1], inner.slice(m[0].length)] : ['', inner]);
    remaining = remaining.slice(end + 1).trimStart();
  }
  return { blocks, rest: remaining.trim() };
}

/** Removes the leading [ROLE: …] / [CONTEXT: …] blocks the client adds to every message. */
export function stripPromptContextBlocks(prompt: string): string {
  const original = String(prompt || '').trim();
  return promptBlocks(original).rest || original;
}

function clip(text: string, max: number): string {
  const clean = String(text || '').trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()} …` : clean;
}

function docMillis(d: any): number {
  return d.get?.('createdAt')?.toMillis?.() ?? d.createTime?.toMillis?.() ?? 0;
}

/**
 * The last few turns of this conversation, oldest first. With a conversation
 * id only that conversation is read (an equality filter needs no extra
 * index); without one, the newest documents in the collection stand in, as
 * older clients never sent an id. The same stands in when the client says
 * the conversation already had turns but none carry its id: a conversation
 * begun before ids were stored. The whole collection is never loaded.
 */
export async function loadChatHistory(snap: any, conversationId: string, priorTurns = 0): Promise<any[]> {
  const col = snap.ref.parent;
  const recent = () => col.orderBy('createdAt', 'desc').limit(CHAT_HISTORY_TURNS * 2).get();
  let docs: any[] = (await (conversationId ? col.where('conversationId', '==', conversationId).get() : recent())).docs;
  const others = () => docs.filter((d: any) => d.id !== snap.id);
  if (conversationId && priorTurns > 0 && others().length === 0) docs = (await recent()).docs;
  return others()
    .sort((a: any, b: any) => docMillis(a) - docMillis(b))
    .slice(-CHAT_HISTORY_TURNS);
}

/** Which earlier documents need their files fetched again: recent ones saved before file text was stored. */
export function attachmentsToReload(docs: any[]): Set<string> {
  const recent = docs.slice(-RELOAD_ATTACHMENT_TURNS);
  return new Set(
    recent
      .filter((d) => {
        const data = d.data?.() || {};
        return !Array.isArray(data['attachmentText']) && Array.isArray(data['attachmentList']) && data['attachmentList'].length > 0;
      })
      .map((d) => d.id)
  );
}

export interface ChatTranscript {
  history: string;
  previousUserPrompt: string;
  previousCited: string[];
}

/**
 * The conversation so far as plain text: each earlier file once, each earlier
 * message without the instruction blocks it repeated, each earlier reply
 * without citation marks (naming the library entries it cited), then this
 * turn's files.
 */
export function chatTranscript(docs: any[], earlier: ChatExtract[][], current: ChatExtract[]): ChatTranscript {
  let history = '';
  let previousUserPrompt = '';
  let previousCited: string[] = [];
  docs.forEach((d, k) => {
    const data = d.data?.() || {};
    const stored = Array.isArray(data['attachmentText']) ? (data['attachmentText'] as unknown[]).filter(isChatExtract) : [];
    for (const att of stored.length ? stored : earlier[k] || []) {
      history += `\n(Previously shared document «${att.name}»)\n${att.text.slice(0, 12_000)}\n`;
    }
    if (data['prompt']) {
      previousUserPrompt = stripPromptContextBlocks(String(data['prompt']));
      history += `User: ${clip(previousUserPrompt, HISTORY_PROMPT_CHARS)}\n`;
    }
    if (data['response']) {
      history += `Assistant: ${replayResponse(data['response'], data['librarySources'])}\n`;
      previousCited = citedTitles(data['librarySources']);
    }
  });
  for (const att of current) {
    history += `\n(Current document «${att.name}»)\n${att.text}\n`;
  }
  return { history, previousUserPrompt, previousCited };
}

/** The corpus version, for traces; empty if the library could not load. */
export function libraryVersion(): string {
  try {
    return String(libraryIndex().corpus.version || '');
  } catch {
    return '';
  }
}

export function citedTitles(librarySources: unknown): string[] {
  return Array.isArray(librarySources) ? librarySources.map((s: any) => String(s?.title || '')).filter(Boolean).slice(0, 5) : [];
}
