import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import { enforcePublicReadRateLimit, isCommunityVisible, publicFeedSolution } from './public-community';
import { communityCover, fallbackCover } from './solution-cover';

const site = 'https://globalsolutionlab.com';
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Separate shared arrivals from reader HTML cached before revalidation was enabled.
const readerUrl = (path: string) => path + '?from=share';

export function shareTarget(path: string) {
  const match = /^\/share\/(solution-view|solution-preview)\/([^/]+)\/?$/.exec(path);
  if (!match) return;
  let id: string;
  try { id = decodeURIComponent(match[2]); } catch { return; }
  if (!id.trim() || id.length > 200 || id === '.' || id === '..' || /[\/\\\x00-\x1f]/.test(id)) return;
  return { id, path: '/' + match[1] + '/' + encodeURIComponent(id) };
}

// Only the same public fields used on the home feed may reach a social crawler.
export function sharePage(path: string, snapshot?: Pick<admin.firestore.DocumentSnapshot, 'id' | 'data'>) {
  const visible = snapshot && isCommunityVisible(snapshot.data());
  const feed = visible ? publicFeedSolution(snapshot) : null;
  const title = escapeHtml(String(feed?.title || 'Global Solutions Lab'));
  let metadata = '';
  if (feed) {
    const excerpt = String(feed.description || 'Explore this community solution at Global Solutions Lab.');
    const description = escapeHtml(excerpt.length > 200 ? excerpt.slice(0, 197).trimEnd() + '…' : excerpt);
    const item = { image: feed.image, title: String(feed.title), category: feed.category, solutionId: String(feed.solutionId) };
    let image = site + fallbackCover(item);
    try {
      const url = new URL(communityCover(item).replace(/^(?:\.\.\/|\.\/)+assets\//, '/assets/'), site);
      if (url.protocol === 'https:' && !url.username && !url.password) image = url.href;
    } catch { /* Keep the topic illustration. */ }
    metadata = `<meta property="og:type" content="article">
<meta property="og:site_name" content="Global Solutions Lab">
<meta property="og:url" content="${site}/share${escapeHtml(path)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${escapeHtml(image)}">`;
  }
  // Social crawlers read the head. Browsers go to the normal authenticated or
  // guest reader, without adding a second entry to their Back history.
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title>
${metadata}
</head><body><a id="reader" href="${escapeHtml(readerUrl(path))}">Open solution at Global Solutions Lab</a>
<script>location.replace(document.getElementById('reader').href)</script></body></html>`;
}

export const serveSolutionShare = functions
  .runWith({ timeoutSeconds: 15, memory: '256MB' })
  .https.onRequest(async (request, response) => {
    response.set('Cache-Control', 'private, no-store');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.set('Allow', 'GET, HEAD').status(405).end();
      return;
    }
    const target = shareTarget(request.path);
    if (!target) { response.status(404).end(); return; }
    try {
      enforcePublicReadRateLimit({ rawRequest: request }, 'share');
      const doc = await admin.firestore().collection('solutions').doc(target.id).get();
      response.type('html').send(sharePage(target.path, doc));
    } catch (err) {
      if (err instanceof functions.https.HttpsError && err.code === 'resource-exhausted') {
        response.status(429).end();
        return;
      }
      functions.logger.warn('Unable to render social metadata');
      response.redirect(302, readerUrl(target.path));
    }
  });
