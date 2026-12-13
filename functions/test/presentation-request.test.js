const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const JSZip = require('jszip');

// Run the real v1 trigger and PPTX writer. External APIs and persistence are in-memory.
process.env.CLOUD_RUNTIME_CONFIG = JSON.stringify({
  gemini: {key: 'test'}, stripe: {secret_key_earthgame: 'test'},
  sendgrid: {key: 'SG.example.test'}, twilio: {account_sid: 'ACtest', auth_token: 'test'},
});
process.env.FIREBASE_CONFIG = JSON.stringify({projectId: 'demo-presentation'});
const admin = require('firebase-admin');
const { Storage } = require('@google-cloud/storage');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const genai = require('@google/genai');
const { google } = require('googleapis');

let run;
const driveQuota = 'Service Accounts do not have storage quota. Leverage shared drives or use OAuth delegation instead.';
const googleExport = Buffer.from('Google Slides export');
const title = 'Solar power for rural clinics';
const plan = {
  title,
  subtitle: 'Keeping care available after sunset',
  narrative: 'Local clinics can keep vaccine fridges running during an outage.',
  slides: ['hero', 'split', 'steps', 'comparison', 'image', 'quote', 'dashboard', 'roadmap'].map((layout, i) => ({
    title: 'Clinic milestone ' + (i + 1), layout,
    bullets: ['Train local technicians', 'Review weekly outages', 'Identify pilot clinics'],
    imagePrompt: 'Clinic scene ' + i, notes: 'Review the pilot', visualCue: 'A clinic after sunset',
  })),
};
function assertDefined(value) {
  assert.notEqual(value, undefined, 'Firestore does not accept undefined values');
  if (value && typeof value === 'object') Object.values(value).forEach(assertDefined);
}
const firestore = () => ({
  doc: path => {
    assert.equal(path, 'solutions/clinic');
    return {
      get: async () => ({exists: true, data: () => ({title, strategyReview: plan.narrative})}),
      set: async data => { assertDefined(data); run.documents = data.documents; },
      collection: name => ({doc: id => ({set: async data => {
        assert.equal(name, 'presentations');
        assert.equal(id, 'fixture');
        assertDefined(data);
        run.viewer = data;
      }})}),
    };
  },
});
firestore.FieldValue = {serverTimestamp: () => 'now', arrayUnion: entry => [entry]};
Object.defineProperty(admin, 'firestore', {value: firestore, configurable: true});
Storage.prototype.bucket = () => ({
  file: path => ({save: async (bytes, options) => {
    if (run.storageError) throw new Error('Storage quota exceeded');
    run.files.set(path, {bytes, options});
  }}),
});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
global.fetch = async url => run?.withImages && url.includes('generated-')
  ? new Response(png, { headers: { 'content-type': 'image/png' } })
  : new Response(null, {status: 404});
GoogleGenerativeAI.prototype.getGenerativeModel = () => ({
  generateContent: async () => {
    run.plans++;
    if (run.plannerDown) throw new Error('429 quota');
    return {response: {text: () => JSON.stringify(plan)}};
  },
});
genai.GoogleGenAI = class {
  models = {generateContent: async ({model}) => {
    run.imageModels.push(model);
    if (run.withImages) return { parts: [{inlineData: {data: png.toString('base64')}}] };
    throw Object.assign(new Error('Image model unavailable'), {status: 404});
  }};
};
google.auth.GoogleAuth.prototype.getClient = async () => ({});
google.drive = () => ({
  files: {
    get: async () => ({data: {mimeType: 'application/vnd.google-apps.folder'}}),
    create: async () => {
      if (run.driveError) throw new Error(run.driveError);
      return {data: {id: 'slides-id'}};
    },
    export: async () => ({data: googleExport}),
  },
  permissions: {create: async () => {}},
});
google.slides = () => ({
  presentations: {get: async () => ({data: {slides: []}}), batchUpdate: async () => {}},
});
const { onPresentationRequest } = require('../lib/index');

async function generate(options = {}) {
  run = {plans: 0, files: new Map(), imageModels: [], ...options};
  await onPresentationRequest.run({
    id: 'fixture',
    data: () => ({solutionId: 'clinic'}),
    ref: {update: async fields => { assertDefined(fields); Object.assign(run, fields); }},
  }, {params: {uid: 'author', docId: 'fixture'}});
  return run;
}

test('Drive service account quota and unavailable images still yield a real editable deck', async () => {
  const result = await generate({driveError: driveQuota});
  assert.equal(result.status.state, 'COMPLETED', result.status.message);
  assert.equal(result.plans, 1);
  assert.ok(result.imageModels.length > 0);
  assert.equal(result.imageModels.length, new Set(result.imageModels).size);
  assert.equal(result.response.googleSlidesUrl, undefined);
  assert.equal(result.response.downloadUrl, result.documents[0].downloadURL);
  assert.equal(result.response.downloadUrl, result.viewer.pptxDownloadURL);
  assert.equal(result.viewer.slides.length, 11);
  assert.equal(result.response.slideCount, 11);
  const {bytes, options} = result.files.get('ai-presentations/author/clinic/fixture.pptx');
  assert.equal(options.metadata.contentType, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  const zip = await JSZip.loadAsync(bytes, {checkCRC32: true});
  assert.equal(zip.file(/^ppt\/slides\/slide\d+\.xml$/).length, 11);
  assert.match(await zip.file('ppt/slides/slide1.xml').async('text'), /Solar power for rural clinics/);
  assert.match(await zip.file('ppt/slides/slide4.xml').async('text'), /Train local technicians/);
});

test('Drive permissions or another Slides outage also fall back to PowerPoint', async () => {
  const result = await generate({driveError: 'Insufficient permissions'});
  assert.equal(result.status.state, 'COMPLETED');
  assert.ok(result.response.downloadUrl);
  assert.equal(result.viewer.googleSlidesId, undefined);
});

test('when Google Slides works, keep its links and reuse its export', async () => {
  const result = await generate();
  assert.equal(result.status.state, 'COMPLETED');
  assert.equal(result.viewer.googleSlidesId, 'slides-id');
  assert.match(result.response.googleSlidesPresentUrl, /slides-id\/present$/);
  assert.deepEqual(result.files.get(result.response.storagePath).bytes, googleExport);
});

test('an image-backed deck also exports without Drive', async () => {
  const result = await generate({driveError: driveQuota, withImages: true});
  assert.equal(result.status.state, 'COMPLETED');
  assert.match(result.viewer.slides[0].imageUrl, /generated-0\.png/);
  const zip = await JSZip.loadAsync(result.files.get(result.response.storagePath).bytes, {checkCRC32: true});
  assert.ok(zip.file(/^ppt\/media\/.+\.png$/).length);
});

test('when planning and Slides both fail, the outline uses this project’s own words', async () => {
  const result = await generate({driveError: driveQuota, plannerDown: true});
  assert.equal(result.status.state, 'COMPLETED', result.status.message);
  assert.ok(result.viewer.slides.some(slide => slide.bullets.includes(plan.narrative)));
  assert.equal(result.imageModels.length, 0);
  assert.doesNotMatch(JSON.stringify(result.viewer), /SocraticLens|chatbots/);
});

test('a real file save failure is reported accurately and never marked ready', async () => {
  const result = await generate({driveError: driveQuota, storageError: true});
  assert.equal(result.status.state, 'ERRORED');
  assert.match(result.status.message, /save the PowerPoint/);
  assert.equal(result.documents, undefined);
  assert.equal(result.response, undefined);
});
