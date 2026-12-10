type DemoEmailDetails = {
  name: string;
  email: string;
  demoTime: string;
  notes?: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]!));
}

/** Build both demo emails locally so an old hosted template cannot restore old branding. */
export function buildDemoEmails(
  data: DemoEmailDetails,
  startUTC: Date,
  timeZone: string,
  meetingLink: string,
  appBaseUrl: string
) {
  const brand = 'Global SolutionsLab';
  const name = String(data.name || '').trim();
  const firstName = name.split(/\s+/)[0] || 'there';
  const email = String(data.email || '').trim();
  const notes = String(data.notes || '').trim();
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(startUTC);
  const zoneLabel = new Intl.DateTimeFormat('en-US', {
    timeZone, timeZoneName: 'short',
  }).formatToParts(startUTC).find((part) => part.type === 'timeZoneName')!.value;
  const time = `${data.demoTime} ${zoneLabel}`;
  const baseUrl = appBaseUrl.replace(/\/$/, '');
  const safeMeetingLink = escapeHtml(meetingLink);
  const notesHtml = notes
    ? `<h2 style="margin:24px 0 8px;font-size:16px;">Your questions and notes</h2><p style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere;">${escapeHtml(notes)}</p>`
    : '';

  function render(adminEmail: boolean): string {
    const detailRows = [
      ...(adminEmail ? [['Participant', name || 'Not provided'], ['Email', email]] : []),
      ['Date', date], ['Time', time], ['Duration', '30 minutes'], ['Location', 'Google Meet'],
    ].map(([label, value]) => `<tr><th scope="row" align="left" style="padding:9px 12px 9px 0;width:90px;vertical-align:top;font-size:14px;font-weight:400;color:#64748b;">${label}</th><td style="padding:9px 0;font-size:14px;font-weight:600;color:#0f172a;overflow-wrap:anywhere;">${escapeHtml(value)}</td></tr>`).join('');
    const intro = adminEmail
      ? `<p style="margin:0 0 16px;">Hi team,</p><p style="margin:0 0 20px;"><strong>${escapeHtml(name || 'A participant')}</strong> has booked a ${brand} demo. The booking details and calendar invitation are below.</p>`
      : `<p style="margin:0 0 16px;">Hi ${escapeHtml(firstName)},</p><p style="margin:0 0 20px;">Your ${brand} demo is confirmed. We look forward to exploring ideas and building practical solutions with you.</p>`;
    const body = adminEmail
      ? `<h2 style="margin:24px 0 8px;font-size:18px;">Prepare for the session</h2><p style="margin:0;">Review the participant's questions below and be ready to guide them through the platform and its collaborative problem-solving process.</p>${notesHtml.replace('Your questions and notes', 'Participant questions and notes')}<p style="margin:20px 0 0;">Participant contact: <a href="mailto:${escapeHtml(email)}" style="color:#0f766e;">${escapeHtml(email)}</a></p>`
      : `<h2 style="margin:24px 0 10px;font-size:18px;">More than a walkthrough</h2><p style="margin:0 0 12px;">In this 30-minute hands-on session, you'll experience ${brand} in action: a collaborative way to explore challenges, organize knowledge, and co-create solutions.</p><ul style="margin:0;padding-left:22px;"><li>Take part in the thinking process behind the platform.</li><li>Discover how individuals and teams turn ideas into real-world solutions.</li><li>Explore tools for collaboration and innovation.</li></ul><p style="margin:16px 0 0;">Inspired by Buckminster Fuller's approach to solving global challenges, the session invites you to bring your curiosity, your questions, and a willingness to think and build together.</p>${notesHtml}`;
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${brand} Demo</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#334155;">
<div style="display:none;max-height:0;overflow:hidden;">${adminEmail ? 'New demo booking' : 'Your demo is confirmed'}: ${escapeHtml(date)} at ${escapeHtml(time)}.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
<tr><td align="center" style="padding:28px 24px 22px;border-bottom:4px solid #0f766e;"><a href="${escapeHtml(baseUrl)}" style="text-decoration:none;"><img src="${escapeHtml(baseUrl)}/assets/img/gsl-logo.png" width="88" height="88" alt="${brand} logo" style="display:block;border:0;margin:0 auto 12px;"></a><p style="margin:0;color:#0f766e;font-size:20px;font-weight:700;">${brand}</p><h1 style="margin:12px 0 0;font-size:26px;line-height:1.25;color:#0f172a;">${adminEmail ? 'New demo booking' : 'Your demo is confirmed'}</h1></td></tr>
<tr><td style="padding:26px 24px;font-size:16px;line-height:1.65;">${intro}
<table width="100%" cellspacing="0" cellpadding="0" aria-label="Demo details" style="border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">${detailRows}</table>
${body}
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 16px;"><tr><td bgcolor="#0f766e" style="border-radius:8px;"><a href="${safeMeetingLink}" style="display:inline-block;padding:13px 22px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;">Join the demo</a></td></tr></table>
<p style="margin:0 0 14px;font-size:13px;color:#64748b;overflow-wrap:anywhere;">Or open this meeting link: <a href="${safeMeetingLink}" style="color:#0f766e;">${safeMeetingLink}</a></p>
<p style="margin:0;font-size:14px;">Add the attached calendar invitation to your calendar so you have the session details handy.</p>
${adminEmail ? '' : '<p style="margin:20px 0 0;">Have a question before the session? Simply reply to this email.</p><p style="margin:20px 0 0;">See you soon,<br><strong>The Global SolutionsLab Team</strong></p>'}
</td></tr><tr><td align="center" style="padding:18px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;"><a href="${escapeHtml(baseUrl)}" style="color:#0f766e;text-decoration:none;">${brand}</a> &middot; Think together. Build solutions.</td></tr>
</table></td></tr></table></body></html>`;
  }

  const details = `Date: ${date}\nTime: ${time}\nDuration: 30 minutes\nLocation: Google Meet\nMeeting link: ${meetingLink}`;
  const calendarNote = 'Add the attached calendar invitation to your calendar.';
  return {
    participant: {
      subject: `Your ${brand} demo is confirmed - ${date}, ${time}`,
      html: render(false),
      text: `Hi ${firstName},\n\nYour ${brand} demo is confirmed. We look forward to exploring ideas and building practical solutions with you.\n\n${details}\n\nMore than a walkthrough\nIn this 30-minute hands-on session, you'll experience ${brand} in action: a collaborative way to explore challenges, organize knowledge, and co-create solutions.\n\n- Take part in the thinking process behind the platform.\n- Discover how individuals and teams turn ideas into real-world solutions.\n- Explore tools for collaboration and innovation.\n\nInspired by Buckminster Fuller's approach to solving global challenges, bring your curiosity, your questions, and a willingness to think and build together.${notes ? `\n\nYour questions and notes:\n${notes}` : ''}\n\n${calendarNote}\n\nHave a question before the session? Simply reply to this email.\n\nSee you soon,\nThe ${brand} Team`,
    },
    admin: {
      subject: `${brand} demo booked - ${name || 'Participant'} - ${date}, ${time}`,
      html: render(true),
      text: `Hi team,\n\n${name || 'A participant'} has booked a ${brand} demo.\n\nParticipant: ${name || 'Not provided'}\nEmail: ${email}\n${details}\n\nParticipant questions and notes:\n${notes || 'None provided'}\n\nReview the participant's questions and be ready to guide them through the platform and its collaborative problem-solving process.\n\n${calendarNote}`,
    },
  };
}
