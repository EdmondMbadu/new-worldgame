// Who may look at and draw on a project's whiteboard. Uses only a disposable demo project.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const project = 'demo-whiteboard';
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d+$/.test(host || '')) throw new Error('Run scripts/test-whiteboard-rules.mjs.');
const root = `projects/${project}/databases/(default)/documents`;
const encode = value => value === null ? { nullValue: null }
  : typeof value === 'string' ? { stringValue: value }
  : typeof value === 'boolean' ? { booleanValue: value }
  : typeof value === 'number' ? { integerValue: String(value) }
  : Array.isArray(value) ? { arrayValue: { values: value.map(encode) } }
  : { mapValue: { fields: fields(value) } };
const fields = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const token = uid => `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({
  aud: project, iss: `https://securetoken.google.com/${project}`, sub: uid, user_id: uid, email: `${uid}@example.test`, email_verified: true,
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, firebase: { sign_in_provider: 'password' },
})).toString('base64url')}.`;
const headers = uid => ({ 'Content-Type': 'application/json', ...(uid === 'owner!' ? { Authorization: 'Bearer owner' } : uid ? { Authorization: `Bearer ${token(uid)}` } : {}) });
/** Writes documents in one go. `now` lists the fields that take the server's time. */
const write = async (uid, ...docs) => (await fetch(`http://${host}/v1/${root}:commit`, { method: 'POST', headers: headers(uid), signal: AbortSignal.timeout(15000), body: JSON.stringify({
  writes: docs.map(([path, data, mask]) => ({ update: { name: `${root}/${path}`, fields: fields(data) }, ...(mask ? { updateMask: { fieldPaths: mask } } : {}), updateTransforms: path.includes('/whiteboard/') ? [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] : [] })),
}) })).status;
const read = async (uid, id) => (await fetch(`http://${host}/v1/${root}/solutions/${id}/whiteboard`, { headers: headers(uid), signal: AbortSignal.timeout(15000) })).status;
const page = (item = 'aaaaaa') => ({ els: { [item]: { k: 'note', x: 1, y: 2 } } });
const meta = { v: 1, key: 'k'.repeat(28), by: 'mate' };
const OK = 200, NO = 403;

before(async () => {
  const people = { teamMemberEmails: ['owner@example.test', 'mate@example.test'], solutionAdminEmails: ['owner@example.test'], authorAccountId: 'owner', authorEmail: 'owner@example.test' };
  assert.equal(await write('owner!', ['solutions/team', people], ['solutions/private', { ...people, isPrivate: true }], ['solutions/early', { authorAccountId: 'owner' }],
    ['solutions/class', { ...people, challengePageId: 'c1' }], ['challengePages/c1', { authorId: 'teacher', isPrivate: true }], ['users/boss', { admin: 'true' }]), OK);
});

test('the team draws, other members look, and nobody outside a private project sees it', async () => {
  assert.equal(await write('mate', ['solutions/team/whiteboard/meta', meta], ['solutions/team/whiteboard/sa', page()]), OK);
  assert.equal(await write('stranger', ['solutions/team/whiteboard/sa', page()]), NO);
  assert.equal(await read('stranger', 'team'), OK);
  assert.equal(await read(null, 'team'), NO);
  assert.equal(await read('stranger', 'private'), NO);
  assert.equal(await read('mate', 'private'), OK);
});

test('class leaders, platform admins and projects without a team list are let in', async () => {
  assert.equal(await write('teacher', ['solutions/class/whiteboard/sa', page()]), OK);
  assert.equal(await write('boss', ['solutions/private/whiteboard/sa', page()]), OK);
  assert.equal(await write('stranger', ['solutions/early/whiteboard/sa', page()]), OK);
});

test('only those who run the project can open the board to everyone', async () => {
  assert.equal(await write('mate', ['solutions/team/whiteboard/meta', { open: true }, ['open']]), NO);
  assert.equal(await write('owner', ['solutions/team/whiteboard/meta', { open: true }, ['open']]), OK);
  assert.equal(await write('stranger', ['solutions/team/whiteboard/sa', page('abbbbb')]), OK);
  assert.equal(await write('owner', ['solutions/team/whiteboard/meta', { open: false }, ['open']]), OK);
  assert.equal(await write('stranger', ['solutions/team/whiteboard/sa', page('accccc')]), NO);
});

test('pages keep their shape and the live channel cannot be swapped', async () => {
  assert.equal(await write('mate', ['solutions/team/whiteboard/other', page()]), NO);
  assert.equal(await write('mate', ['solutions/team/whiteboard/sb', { ...page(), more: 1 }]), NO);
  assert.equal(await write('mate', ['solutions/team/whiteboard/sb', { els: 'text' }]), NO);
  assert.equal(await write('mate', ['solutions/team/whiteboard/meta', { key: 'z'.repeat(28) }, ['key']]), NO);
  assert.equal(await write('mate', ['solutions/team/whiteboard/meta', { bg: 'other' }, ['bg']]), NO);
});

test('a change to every page of the board goes through in one write', async () => {
  const pages = [...'0123456789abcdefghijklmnopqrstuvwxyz'].map(c => [`solutions/team/whiteboard/s${c}`, page(`${c}zzzzz`)]);
  assert.equal(await write('mate', ...pages), OK);
});
