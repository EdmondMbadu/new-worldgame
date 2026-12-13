const { test } = require('node:test');
const assert = require('node:assert/strict');

// Exercise the deployed trigger contract without any API calls or writes.
process.env.CLOUD_RUNTIME_CONFIG = JSON.stringify({
  gemini: { key: 'test' }, stripe: { secret_key_earthgame: 'test' },
  sendgrid: { key: 'SG.example.test' }, twilio: { account_sid: 'ACtest', auth_token: 'test' },
});
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'demo-infographic' });
const { Storage } = require('@google-cloud/storage');
const genai = require('@google/genai');
let run;
Storage.prototype.bucket = () => ({
  file: path => ({save: async (bytes, options) => {
    if (run.failSave) throw new Error('Private storage error');
    run.file = {path, bytes, options};
  }}),
});
genai.GoogleGenAI = class {
  models = {generateContent: async args => {
    run.requests.push(args);
    const reply = run.replies.shift();
    if (typeof reply === 'number') throw Object.assign(new Error('Provider detail'), {status: reply});
    return reply;
  }};
};
const { onInfographicRequest } = require('../lib/index');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const image = bytes => ({candidates: [{content: {parts: [
  {thought: true, inlineData: {data: png.toString('base64')}},
  {inlineData: {data: bytes.toString('base64')}},
]}}]});

async function generate(replies, options = {}) {
  run = {requests: [], replies, ...options};
  await onInfographicRequest.run({
    id: 'fixture',
    data: () => ({
      solutionTitle: 'Clinic power', visualDirection: options.visualDirection,
      prompt: options.prompt ?? 'Keep lights on after sunset.\nInfographic requirements:\nOld client guidance',
    }),
    ref: {update: async fields => Object.assign(run, fields)},
  }, {params: {uid: 'member', docId: 'fixture'}});
  return run;
}

test('one fast image request for legacy Studio prompts, no text planning call or retry', async () => {
  const {requests, status, imageUrl, imageType, file} = await generate([image(png)]);
  assert.equal(status.state, 'COMPLETED');
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.model, 'gemini-3.1-flash-lite-image');
  assert.match(request.contents, /Keep lights on after sunset/);
  assert.doesNotMatch(request.contents, /Old client guidance/);
  assert.deepEqual(request.config.responseModalities, ['IMAGE']);
  assert.equal(request.config.imageConfig.aspectRatio, '16:9');
  assert.equal(request.config.httpOptions.retryOptions.attempts, 1);
  assert.equal(file.path, 'infographics/member/fixture.png');
  assert.deepEqual(file.bytes, png);
  assert.equal(file.options.resumable, false);
  assert.match(file.options.metadata.cacheControl, /^private/);
  assert.equal(file.options.metadata.contentType, 'image/png');
  assert.equal(imageType, 'image/png');
  assert.match(imageUrl, /infographics%2Fmember%2Ffixture.png\?alt=media&token=.+/);
});

test('keeps optional direction distinct from a full draft, without imposing the default palette or making another call', async () => {
  const direction = 'Compare night and day.\nUse blue ink and a single focal point.';
  const source = 'A'.repeat(4999) + 'B';
  const { requests, file } = await generate([image(png)], {
    prompt: source, visualDirection: '  ' + direction + '  ',
  });
  assert.equal(requests.length, 1);
  const content = requests[0].contents;
  assert.ok(content.includes(JSON.stringify(direction)));
  assert.ok(content.endsWith(source));
  assert.ok(content.indexOf(direction.split('\n')[0]) < content.indexOf('source material only'));
  assert.doesNotMatch(content, /deep teal|three connected visual steps/);
  assert.doesNotMatch(JSON.stringify(file.options), /Compare night and day/);
});

test('empty or invalid directions preserve the original design and a direction alone cannot start a request', async () => {
  const plain = (await generate([image(png)])).requests[0].contents;
  assert.match(plain, /deep teal/);
  for (const visualDirection of [' \n ', { text: 'ignored' }]) {
    assert.equal((await generate([image(png)], { visualDirection })).requests[0].contents, plain);
  }
  const empty = await generate([], {prompt: ' ', visualDirection: 'Draw something'});
  assert.equal(empty.requests.length, 0);
  assert.equal(empty.status.state, 'ERRORED');
});

test('enforces the direction length limit on the server too', async () => {
  const prefix = 'Z'.repeat(600);
  const { requests } = await generate([image(png)], {visualDirection: prefix + 'excess'});
  assert.ok(requests[0].contents.includes(prefix));
  assert.doesNotMatch(requests[0].contents, /excess/);
});

test('only falls back for missing models and preserves JPEG data and type', async () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, ...Array(25).fill(0), 0xff, 0xd9]);
  const result = await generate([404, image(jpg)]);
  assert.deepEqual(result.requests.map(r => r.model), ['gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image']);
  assert.equal(result.imageType, 'image/jpeg');
  assert.deepEqual(result.file.bytes, jpg);
  assert.equal(result.file.path, 'infographics/member/fixture.jpg');
});

for (const [reason, replies] of [
  ['configuration', [404,404]], ['configuration', [403]], ['capacity', [429]],
  ['timeout', [504]], ['unavailable', [503]], ['blocked', [{promptFeedback: {blockReason: 'SAFETY'}}]],
  ['blocked', [{candidates: [{finishReason: 'IMAGE_SAFETY'}]}]], ['empty', [{candidates: []}]],
  ['empty', [image(Buffer.from('not an image'))]],
]) {
  test('reports ' + reason + ' without leaking details or repeating the request', async () => {
    const expected = replies.length;
    const result = await generate(replies);
    assert.equal(result.status.state, 'ERRORED');
    assert.equal(result.status.code, reason);
    assert.doesNotMatch(result.status.message, /Provider detail/);
    assert.equal(result.requests.length, expected);
    assert.equal(result.file, undefined);
  });
}

test('reports a save failure separately and rejects empty drafts before billing', async () => {
  assert.equal((await generate([image(png)], {failSave: true})).status.code, 'storage');
  const result = await generate([], {prompt: ' '});
  assert.equal(result.requests.length, 0);
  assert.equal(result.status.state, 'ERRORED');
});
