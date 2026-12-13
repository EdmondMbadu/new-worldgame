const site = 'https://globalsolutionlab.com';
const brand = 'Global Solutions Lab';
const subject = 'Welcome to Global Solutions Lab';
const author = 'Medard Gabel';
const role = 'Director, EarthGame Inc. · Global Solutions Lab Designer';
const caption = 'Medard Gabel and children prepare for a World Game presentation.';
const heading = 'Turn Your Ideas into Real Solutions';
const introduction = [
  'Global Solutions Lab is a platform, a space for work and play, for discovering and developing solutions to real-world problems and getting those solutions implemented.',
  'Its goal is to have real impact, to change the world, by providing you and millions of other like-minded, creative individuals with space and tools for developing solutions to the problems and issues you care about.',
  'It is a place to focus your creativity, experience, values, and perspective on problems and issues that matter. The Lab provides tools and shows you how to use them to find new paths to action and impact. You can develop strategic designs, plans, and solutions that are viable, regenerative, inclusive, resilient, and cost-effective, and get them implemented.',
  'That it is also fun helps.',
];
const history = [
  'Global Solutions Lab is a direct descendant and outgrowth of the original World Game, inspired by and based on the work and vision of Buckminster Fuller. The Lab’s developers worked with Fuller on the first iterations of the World Game.',
  'That work points to the need for a new world, one that goes beyond replacing the old world to create new options and solutions that open up possibilities for everyone.',
  'Global Solutions Lab empowers you to develop new options for a better future that works for all life on Earth, not just those with large quantities of money and the delusion of thinking they are in control.',
];
const parts = [
  'Global Solutions Lab brings the technological advances of the 21st century together with the design science methods used to play the original World Game “longhand” in month-long World Game workshops and shorter in-person and online Global Solutions Labs.',
  'It brings together an easy-to-use interface, AI, a method for developing real-world solutions, comprehensive world statistical resources, solution libraries, and a community of problem solvers.',
  'The Lab builds on the strengths of a diverse, collaborative global community that spans cultures, disciplines, and generations. It connects that community with organizations implementing solutions.',
];
const yourRole = [
  'Your role, and your challenge, in Global Solutions Lab is to develop solutions to global and local problems.',
  'You also have a critical role in making other teams’ solutions better. You may be chosen at random to evaluate other strategies. Here you will have the opportunity to learn what other teams are doing and help make their work better.',
  'You win, and we all win, when your solution makes it through peer review, enters the Global Solutions Lab Tournament, and is added to the Solutions Library.',
  'Ideally, you develop your solution as part of a team, but you can also work on your own. If someone comes to mind as you read this, invite them to develop your solution with you.',
  'The fact that you are here is important. It matters for the world, for you, and for the community you will be part of as you work together on what you care about.',
  'Thank you.',
];
const description = 'Read more about Global Solutions Lab, its features and history, and how organizations and schools can use it.';
const verification = 'If you received a separate verification email, use the link in that message to activate your account.';
const links = {
  start: site + '/create-solution',
  explore: site + '/solutions/',
  guide: site + '/blogs/instructions',
  pdf: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/blogs%2FGlobal%20Soluitions%20Lab%20description%205.0.docx.pdf?alt=media&token=15ee270c-b108-4c5d-a923-5e11c086987d',
  facebook: 'https://www.facebook.com/GlobalSolutionsLab',
  x: 'https://x.com/game_newwo42099',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]!));
}

const ink = '#192f29';
const teal = '#10685f';
const link = `color:${teal};text-decoration:underline;`;
const kicker = `font:bold 11px/17px Arial,Helvetica,sans-serif;letter-spacing:1.6px;color:${teal};text-transform:uppercase;`;
const body = 'font:16px/26px Arial,Helvetica,sans-serif;color:#30413c;margin:0 0 16px;';
const paragraph = (value: string) => `<p style="${body}">${escapeHtml(value)}</p>`;
const section = (number: string, title: string, paragraphs: string[]) => `
  <h3 style="margin:26px 0 13px;font:normal 26px/32px Georgia,serif;color:${ink}">
    <span style="color:${teal}">${number}.</span> ${title}
  </h3>
  ${paragraphs.map(paragraph).join('')}`;

// The Auth trigger may run before a profile or display name exists.
export function buildWelcomeEmail(user: { email?: string | null; displayName?: string | null; emailVerified?: boolean }) {
  const to = user.email?.trim();
  if (!to) return null;
  const first = user.displayName?.trim().split(/\s+/)[0];
  const greeting = first && first.length <= 45 && !first.includes('@') ? 'Hello ' + first + ',' : '';
  const note = user.emailVerified ? '' : verification;
  const text = [
    subject, author + '\n' + role, greeting,
    ...introduction, ...history, '[' + caption + ']',
    heading, '1. Parts and Wholes', ...parts, '2. Your Role', ...yourRole,
    description + '\n' + links.pdf,
    note, 'Start a solution: ' + links.start,
    'Explore the Solutions Library: ' + links.explore,
    'Take the short tour: ' + links.guide,
    brand + '\n' + site, 'Facebook: ' + links.facebook + '\nX: ' + links.x,
  ].filter(Boolean).join('\n\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${subject}</title>
  <style>@media(max-width:480px){.title{font-size:34px!important;line-height:38px!important}.pad{padding-left:6%!important;padding-right:6%!important}}</style>
</head>
<body style="margin:0;padding:0;background:#f1f1eb">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">A welcome from Medard Gabel on the origins of the Lab, your role, and turning ideas into real solutions.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f1eb">
    <tr><td align="center" style="padding:22px 9px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#fffefa"
        style="width:100%;max-width:620px;border-radius:18px;border:1px solid #dedfd9;text-align:left">
        <tr><td class="pad" style="padding:24px 7% 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px solid #d9e1da">
            <tr>
              <td width="49" style="padding-bottom:19px"><a href="${site}"><img src="${site}/assets/img/gsl-logo.png" width="39" height="39" alt="" style="display:block;border:0"></a></td>
              <td style="padding-bottom:19px"><a href="${site}" style="font:24px/27px Georgia,serif;color:${ink};text-decoration:none">Global Solutions <em style="color:${teal}">Lab</em></a></td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="pad" style="padding:26px 7% 4px">
          <p style="${kicker}margin:0 0 12px">A letter from Medard Gabel</p>
          <h1 class="title" style="margin:0 0 24px;font:normal 45px/49px Georgia,serif;letter-spacing:-1px;color:${ink}">Welcome to<br><em style="color:${teal}">Global Solutions Lab.</em></h1>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
            <tr>
              <td width="68"><img src="${site}/assets/img/medard.jpeg" alt="" width="52" height="62" style="display:block;border-radius:50%;border:0"></td>
              <td style="font:13px/20px Arial,sans-serif;color:#52645d"><strong style="font:bold 16px/24px Arial,sans-serif;color:${ink}">${author}</strong><br>${role}</td>
            </tr>
          </table>
          <div style="height:22px;line-height:22px">&nbsp;</div>
          ${greeting ? paragraph(greeting) : ''}
          ${introduction.map(paragraph).join('')}
          <h2 style="margin:27px 0 12px;font:normal 27px/32px Georgia,serif;color:${teal}">Our roots in the World Game</h2>
          ${history.map(paragraph).join('')}
        </td></tr>
        <tr><td class="pad" style="padding:4px 7% 24px">
          <img src="${site}/assets/img/world-game-presentation.jpeg" alt="${caption}" width="532" style="width:100%;height:auto;display:block;border-radius:12px">
          <p style="margin:9px 0 0;font:italic 14px/20px Georgia,serif;color:#50665d">${caption}</p>
        </td></tr>
        <tr><td class="pad" style="padding:0 7% 8px">
          <h2 style="border-top:1px solid #d9e1da;margin:0;padding-top:27px;font:normal 32px/37px Georgia,serif;letter-spacing:-.5px;color:${teal}">${heading}</h2>
          ${section('1', 'Parts and Wholes', parts)}
          ${section('2', 'Your Role', yourRole)}
          <p style="${body}">${description} <a href="${escapeHtml(links.pdf)}" style="${link}">Read the Lab overview (PDF)</a></p>
        </td></tr>
        <tr><td class="pad" style="padding:0 7% 24px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e6f1ec" style="border-radius:14px">
            <tr><td style="padding:22px 5%">
              ${note ? `<p style="font:14px/21px Arial,sans-serif;color:#304f45;margin:0 0 15px">${note}</p>` : ''}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td bgcolor="${teal}" style="border-radius:25px">
                  <a href="${links.start}" style="display:inline-block;font:bold 15px/21px Arial,sans-serif;color:#ffffff;text-decoration:none;padding:13px 23px">Start a solution &nbsp;→</a>
                </td>
              </tr></table>
              <p style="font:14px/23px Arial,sans-serif;margin:14px 0 0"><a href="${links.explore}" style="${link}">Explore the Solutions Library</a> &nbsp; · &nbsp; <a href="${links.guide}" style="${link}">Take the short tour</a></p>
            </td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:0 6% 24px;font:13px/20px Arial,sans-serif;color:#56655e">
          <a href="${site}" style="${link}">Global Solutions Lab</a> &nbsp; · &nbsp; <a href="${links.facebook}" style="${link}">Facebook</a> &nbsp; · &nbsp; <a href="${links.x}" style="${link}">X</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return {
    to,
    from: { name: brand, email: 'newworld@newworld-game.org' },
    subject, html, text,
    trackingSettings: { clickTracking: { enable: false, enableText: false } },
  };
}
