import { headingKind, prepareReaderContent, safeReturnPath, solutionParticipantEmails } from './solution-reader-content';

describe('solution reader content', () => {
  const parse = (html: string) => { const el = document.createElement('div'); el.innerHTML = html; return el; };
  it('promotes imported section titles and rejoins continuation lines without changing words', () => {
    const lines = Array.from({length: 25}, (_, i) => `<p><span>Line ${i} continues the thought</span></p>`).join('');
    const source = `<p><span><strong>Problem State</strong></span></p>${lines}<p><span><strong>Preferred State</strong></span></p><p><span>A better future.</span></p>`;
    const result = prepareReaderContent(source, document);
    expect(result.headings.map(h => h.kind)).toEqual(['problem','preferred']);
    expect(parse(result.html).querySelectorAll('p').length).toBeLessThan(27);
    expect(parse(result.html).textContent!.replace(/\s/g, '')).toEqual(parse(source).textContent!.replace(/\s/g, ''));
  });
  it('preserves intentional short paragraphs in ordinary authored content', () => {
    const source = '<h2>Problem</h2><p>First short paragraph.</p><p>Second short paragraph.</p><ul><li>Keep this list</li></ul>';
    const result = parse(prepareReaderContent(source, document).html);
    expect(result.querySelectorAll('p').length).toBe(2);
    expect(result.querySelector('li')?.textContent).toBe('Keep this list');
  });
  it('preserves original anchor targets and creates unique targets for duplicate headings', () => {
    const result = prepareReaderContent('<h1 id="report-section-1">Problem</h1><h2>Problem</h2><a href="#report-section-1">Original link</a>', document);
    expect(new Set(result.headings.map(h => h.id)).size).toBe(2);
    expect(result.headings[0].id).not.toBe('report-section-1');
    expect(parse(result.html).querySelectorAll('#report-section-1').length).toBe(1);
  });
  it('keeps summary content once, in the brief treatment', () => {
    const result = parse(prepareReaderContent('<h2>Strategic Summary</h2><p>Unique summary.</p><h2>Problem State</h2><p>The problem.</p>', document).html);
    expect(result.querySelector('.reader-brief')?.textContent).toContain('Unique summary.');
    expect(result.textContent!.split('Unique summary.').length).toBe(2);
    expect(result.querySelector('.reader-brief')?.textContent).not.toContain('The problem.');
  });
  it('contains wide tables and reserves space for unsized images', () => {
    const result = parse(prepareReaderContent('<table><tr><td>Long data</td></tr></table><img src="/test.png"><img src="/portrait.png" width="400" height="800">', document).html);
    expect(result.querySelector('.reader-table')?.getAttribute('tabindex')).toBe('0');
    expect(result.querySelector('img')?.getAttribute('width')).toBe('960');
    expect(result.querySelectorAll('img')[1].getAttribute('height')).toBe('800');
  });
  it('handles empty and media-only reports without a false reading time', () => {
    expect(prepareReaderContent('', document).hasContent).toBeFalse();
    expect(prepareReaderContent('<p><br></p>', document).hasContent).toBeFalse();
    expect(prepareReaderContent('<img src="/test.png">', document).hasContent).toBeTrue();
    expect(prepareReaderContent('', document).minutes).toBe(1);
  });
  it('classifies costs before implementation when both appear in the heading', () => {
    expect(headingKind('Cost Estimates for Implementation')).toBe('cost');
    expect(headingKind('Action Plan for the Next 6-12 Months')).toBe('implementation');
    expect(headingKind('Our Plan for Achieving the Preferred State')).toBe('strategy');
  });
  it('keeps imported amounts and split table labels out of the section hierarchy', () => {
    const result = parse(prepareReaderContent('<p><strong>30, 000</strong></p><p><strong>and others for 15 clinics)</strong></p><p><strong>3. Logistics Contingency Fund 7, 500</strong></p>',document).html);
    expect(result.querySelector('h2,h3')).toBeNull();
  });
  it('rejects external and backslash return destinations but preserves query strings and fragments', () => {
    for(const path of ['https://example.com','//example.com','/\\example.com','/home\n//evil']) expect(safeReturnPath(path)).toBe('/home');
    expect(safeReturnPath('/landing-alternative?from=reader#community-solutions')).toBe('/landing-alternative?from=reader#community-solutions');
  });
  it('supports legacy participant shapes and removes duplicates', () => {
    expect(solutionParticipantEmails({a:'ONE@example.com',b:{name:'one@example.com'},c:{email:'two@example.com'},d:null})).toEqual(['one@example.com','two@example.com']);
    expect(solutionParticipantEmails(undefined)).toEqual([]);
  });
});
