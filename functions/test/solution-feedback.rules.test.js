// Run with: node scripts/test-solution-feedback-rules.mjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const project = 'demo-solution-feedback';
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8197') throw new Error('Use the disposable solution-feedback emulator.');
const base = `http://127.0.0.1:8197/v1/projects/${project}/databases/(default)/documents`;
const fields = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key,
  typeof value === 'string' ? { stringValue: value } : typeof value === 'boolean' ? { booleanValue: value }
    : typeof value === 'number' ? { integerValue: String(value) } : Array.isArray(value) ? { arrayValue: { values: value.map(v => ({ stringValue: v })) } }
      : { mapValue: { fields: fields(value) } },
]));
const token = uid => `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({
  aud: project, iss: `https://securetoken.google.com/${project}`, sub: uid, user_id: uid,
  email: `${uid}@example.test`, email_verified: true, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
  firebase: { sign_in_provider: 'password' },
})).toString('base64url')}.`;
const request = (path, uid, method = 'GET', data) => fetch(base + path, {
  method, headers: { 'Content-Type': 'application/json', ...(uid ? { Authorization: `Bearer ${uid === 'seed' ? 'owner' : token(uid)}` } : {}) },
  ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}),
});
const feedback = { evaluatorName: 'Evaluator', evaluatorKey: 'evaluator', evaluatorAvatar: '/assets/evaluator.png',
  feedbackText: 'Clarify implementation roles.', feedbackParsed: { scores: [], improvements: [] }, timestamp: Date.now() };

test('saved feedback follows parent solution privacy and validates both creates and updates', async () => {
  for (const uid of ['member', 'outsider', 'admin']) {
    assert.equal((await request(`/users/${uid}`, 'seed', 'PATCH', { email: `${uid}@example.test`, role: uid === 'admin' ? 'admin' : 'individual' })).status, 200);
  }
  for (const [id, isPrivate] of [['community', false], ['private', true], ['invalid', false]]) {
    assert.equal((await request(`/solutions/${id}`, 'seed', 'PATCH', { isPrivate, teamMemberEmails: ['member@example.test'] })).status, 200);
  }
  const path = '/solutions/private/aiFeedback/latest';
  assert.equal((await request('/solutions/invalid/aiFeedback/latest', 'member', 'PATCH', { ...feedback, feedbackText: '' })).status, 403);
  assert.equal((await request('/solutions/invalid/aiFeedback/latest', 'member', 'PATCH', { ...feedback, timestamp: 'invalid' })).status, 403);
  // A missing optional feedback document is a legitimate 404, not permission denied.
  assert.equal((await request(path, 'member')).status, 404);
  assert.equal((await request(path, 'outsider')).status, 403);
  assert.equal((await request(path, 'member', 'PATCH', feedback)).status, 200);
  assert.equal((await request(path, 'member')).status, 200);
  assert.equal((await request(path, 'admin')).status, 200);
  assert.equal((await request(path, 'outsider')).status, 403);
  assert.equal((await request(path)).status, 403);
  assert.equal((await request(path, 'outsider', 'PATCH', feedback)).status, 403);
  assert.equal((await request(path, 'member', 'PATCH', { ...feedback, feedbackText: '' })).status, 403);
  assert.equal((await request(path, 'member', 'PATCH', { ...feedback, unexpectedField: 'invalid' })).status, 403);
  assert.equal((await request(path, 'member', 'PATCH', { ...feedback, feedbackParsed: 'invalid' })).status, 403);
  assert.equal((await request(path, 'member', 'PATCH', { ...feedback, feedbackText: 'Updated feedback.' })).status, 200);
  assert.equal((await request(path, 'member', 'DELETE')).status, 403);
  assert.equal((await request('/solutions/private/aiFeedback/arbitrary', 'member', 'PATCH', feedback)).status, 403);
  assert.equal((await request('/solutions/missing/aiFeedback/latest', 'member', 'PATCH', feedback)).status, 403);
  assert.equal((await request('/solutions/community/aiFeedback/latest', 'outsider', 'PATCH', feedback)).status, 200);
  assert.equal((await request('/solutions/community/aiFeedback/latest', 'outsider')).status, 200);
  assert.equal((await request('/solutions/community/aiFeedback/latest')).status, 403);
  assert.equal((await request('/solutions/community/aiFeedback/invalid', 'outsider', 'PATCH', { ...feedback, timestamp: 'invalid' })).status, 403);
});

test('a missing join request is readable only by its applicant or the team owner', async () => {
  const parent = '/solutions/invite';
  const inbox = parent + '/joinRequests';
  const path = inbox + '/applicant';
  assert.equal((await request(parent, 'seed', 'PATCH', {
    authorAccountId: 'lead', authorEmail: 'lead@example.test', broadcastStatus: 'active',
  })).status, 200);
  assert.equal((await request(parent, 'applicant')).status, 200);
  assert.equal((await request(path, 'applicant')).status, 404);
  assert.equal((await request(path, 'other')).status, 403);
  assert.equal((await request(path)).status, 403);
  assert.equal((await request(inbox, 'applicant')).status, 403);
  assert.equal((await request(inbox, 'lead')).status, 200);
  assert.equal((await request('/solutions/missing/joinRequests/applicant', 'applicant')).status, 403);
  assert.equal((await request('/solutions/private/joinRequests/applicant', 'applicant')).status, 403);
});

test('only the applicant can submit or withdraw and only the current owner can decide', async () => {
  const parent = '/solutions/recruiting';
  const path = parent + '/joinRequests/reader';
  const projectData = {
    ownerAccountId: 'current', ownerEmail: 'current@example.test',
    authorAccountId: 'former', authorEmail: 'former@example.test', broadcastStatus: 'active',
  };
  const now = Date.now();
  const pending = {
    uid: 'reader', email: 'reader@example.test', firstName: 'A', lastName: 'Reader',
    message: 'I can help.', status: 'pending', createdAt: now, updatedAt: now,
  };
  const write = async (user, data) => (await request(path, user, 'PATCH', data)).status;
  const approval = { ...pending, status: 'approved', approvedAt: new Date(now).toISOString(), approvedBy: 'current' };
  const withdrawn = { ...pending, status: 'cancelled', cancelledAt: now };
  const rejected = { ...pending, status: 'rejected', rejectedAt: now };
  assert.equal((await request(parent, 'seed', 'PATCH', { ...projectData, broadcastStatus: 'paused' })).status, 200);
  assert.equal(await write('reader', pending), 403);
  assert.equal((await request(parent, 'seed', 'PATCH', projectData)).status, 200);
  assert.equal(await write('other', pending), 403);
  for (const invalid of [
    { email: 'other@example.test' }, { uid: 'other' }, { message: 'a'.repeat(281) },
    { unexpected: true }, { status: 'approved' }, { createdAt: 0 }, { approvedBy: 'current' },
  ]) assert.equal(await write('reader', { ...pending, ...invalid }), 403);

  assert.equal(await write('reader', pending), 200);
  assert.equal((await request(path, 'reader')).status, 200);
  assert.equal((await request(path, 'current')).status, 200);
  assert.equal((await request(path, 'former')).status, 403);
  assert.equal((await request(path, 'other')).status, 403);
  assert.equal((await request(parent + '/joinRequests', 'current')).status, 200);
  assert.equal((await request(parent + '/joinRequests', 'former')).status, 403);
  assert.equal(await write('reader', approval), 403);
  assert.equal(await write('other', withdrawn), 403);
  assert.equal(await write('reader', withdrawn), 200);
  assert.equal(await write('current', approval), 403);
  // The app uses merge writes. Each PATCH includes the retained timestamp.
  const renewed = { ...pending, cancelledAt: now };
  assert.equal(await write('reader', renewed), 200);
  assert.equal(await write('former', { ...renewed, ...rejected }), 403);
  assert.equal(await write('current', { ...renewed, ...rejected }), 200);
  const resubmission = { ...renewed, rejectedAt: now, message: 'New note' };
  assert.equal(await write('reader', resubmission), 200);
  const decision = { ...resubmission, ...approval, message: resubmission.message };
  assert.equal(await write('current', { ...decision, email: 'other@example.test' }), 403);
  assert.equal(await write('current', decision), 200);
  assert.equal(await write('reader', pending), 403);
  assert.equal((await request(path, 'reader', 'DELETE')).status, 403);
});

test('a participant edit cannot redirect a legacy team inbox', async () => {
  const parent = '/solutions/legacy-invite';
  const solution = { authorAccountId: 'lead', authorEmail: 'lead@example.test', broadcastStatus: 'active' };
  assert.equal((await request(parent, 'seed', 'PATCH', solution)).status, 200);
  assert.equal((await request(parent, 'other', 'PATCH', { ...solution, authorAccountId: 'other' })).status, 403);
  assert.equal((await request(parent, 'lead', 'PATCH', { ...solution, participants: ['reader@example.test'] })).status, 200);
});
