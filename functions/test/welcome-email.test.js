const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWelcomeEmail } = require('../lib/welcome-email');
const email = 'reader@example.org';

test('welcome is a complete standalone Global Solutions Lab email', () => {
  const message = buildWelcomeEmail({ email, displayName: 'Alex Kim' });
  assert.equal(message.to, email);
  assert.equal(message.from.name, 'Global Solutions Lab');
  assert.equal(message.subject, 'Welcome to Global Solutions Lab');
  assert.equal(message.templateId, undefined);
  for (const body of [message.html, message.text]) {
    assert.doesNotMatch(body, /newworld|new world game|\bNWG\b|rocketgoals|sendgrid\.net/i);
    assert.match(body, /Hello Alex,/);
    for (const section of ['Medard Gabel', 'Buckminster Fuller', 'World Game', 'Turn Your Ideas into Real Solutions', 'Parts and Wholes', 'Your Role', 'peer review', 'Global Solutions Lab Tournament', 'Solutions Library']) {
      assert.ok(body.includes(section), section);
    }
    assert.match(body, /separate verification email/);
    assert.doesNotMatch(body, /oobCode|verify-email/);
    for (const path of ['/create-solution', '/solutions/', '/blogs/instructions']) {
      assert.ok(body.includes('https://globalsolutionlab.com' + path));
    }
  }
  for (const [, url] of message.html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(['https://globalsolutionlab.com', 'https://firebasestorage.googleapis.com', 'https://www.facebook.com', 'https://x.com'].includes(new URL(url).origin));
  }
  for (const asset of ['gsl-logo.png', 'medard.jpeg', 'world-game-presentation.jpeg', 'docx.pdf']) {
    assert.ok(message.html.includes(asset));
  }
});

test('handles accounts with a missing profile, no email, or an already verified address', () => {
  assert.equal(buildWelcomeEmail({}), null);
  assert.equal(buildWelcomeEmail({email: '  '}), null);
  const message = buildWelcomeEmail({email, emailVerified: true});
  assert.doesNotMatch(message.html, /Hello ,/);
  assert.doesNotMatch(message.html + message.text, /verification email|undefined|null/);
});

test('a display name cannot supply markup or change the email subject', () => {
  const message = buildWelcomeEmail({email, displayName: '<script>\nHello'});
  assert.doesNotMatch(message.html, /<script>/);
  assert.match(message.html, /Hello &lt;script&gt;,/);
  assert.equal(message.subject, 'Welcome to Global Solutions Lab');
});
