const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sharePage, shareTarget } = require('../lib/solution-share');

const target = '/solution-view/abc';
const doc = (overrides = {}) => ({ id: 'abc', data: () => ({
  isPrivate: false, feedEligible: true, moderationLegacyExempt: true,
  title: 'Clinics & "care" <script>for all</script>', description: '<p>Clean energy</p>',
  image: 'https://example.org/cover.jpg?x=1&y=2', authorEmail: 'confidential@example.org', ...overrides
}) });

test('only accepts single document IDs on the two solution readers', () => {
  for (const reader of ['solution-view', 'solution-preview']) {
    assert.deepEqual(shareTarget('/share/' + reader + '/ab%20cd/'), {id:'ab cd',path:'/' + reader + '/ab%20cd'});
  }
  for (const path of ['//example.org', '/share/home/a', '/share/solution-view/%2f', '/share/solution-preview/%2e%2E', '/share/solution-view/abc/sub', '/share/solution-preview/%']) {
    assert.equal(shareTarget(path), undefined);
  }
});
test('unavailable and private documents have identical generic responses', () => {
  for (const changes of [{isPrivate:true},{communityVisibility:'private'},{feedEligible:false},{moderation:{status:'pending'}},{moderationLegacyExempt:false}]) {
    assert.equal(sharePage(target,doc(changes)), sharePage(target));
  }
  assert.doesNotMatch(sharePage(target), /og:image|twitter:title/);
});
test('renders escaped social metadata and a clean link without author or account data', () => {
  const html = sharePage(target,doc());
  assert.match(html, /og:title" content="Clinics &amp; &quot;care&quot; &lt;script&gt;/);
  assert.match(html, /og:description" content="Clean energy"/);
  assert.match(html, /twitter:image" content="https:\/\/example.org\/cover.jpg\?x=1&amp;y=2"/);
  assert.match(html, /og:url" content="https:\/\/globalsolutionlab.com\/share\/solution-view\/abc"/);
  assert.match(html, /href="\/solution-view\/abc\?from=share"/);
  assert.doesNotMatch(html, /confidential|<script>for all/);
});
test('uses a themed cover when no usable image is available', () => {
  assert.match(sharePage(target,doc({image:'javascript:bad'})), /assets\/img\/community\/health.webp/);
});
