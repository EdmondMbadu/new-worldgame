import { historicalContent, overviewContent } from './historical-reader';
import { applyRevision } from '../../utils/publication';

describe('Historical editions', () => {
  const page = '<article class="doc" data-version="v"><h1>Title</h1><div id="byline"></div>' +
    '<div id="text"><p data-field="section0_0">Text<sup class="fn"><a href="#note-1">1</a></sup></p>' +
    '<section class="notes"><span id="note-1">Source</span></section><div id="build">Build</div></div></article>';
  it('keeps note links and illustrations while removing unrelated controls and styling', () => {
    const body = historicalContent(page, '<img style="width:300px" src="/art.jpg">', {
      version:'v',revision:1,changes:{section0_0:'Corrected [[1]]'},
    });
    expect(body).toContain('Corrected <sup');
    expect(body).toContain('href="#note-1"');
    expect(body).toContain('src="/art.jpg"');
    expect(body).not.toContain('width:300px');
    expect(body).not.toContain('Build');
    expect(body.indexOf('Original illustrations')).toBeLessThan(body.indexOf('class="notes"'));
  });
  it('does not reuse an older revision for a new source', () => {
    const body = historicalContent(page, '', {version:'previous',revision:1,changes:{section0_0:'Wrong'}});
    expect(body).not.toContain('Wrong');
  });
  it('creates author links and treats corrections as plain text', () => {
    const doc = new DOMParser().parseFromString(page,'text/html');
    applyRevision(doc,{version:'v',revision:1,changes:{authors:'Person A | Canada\nPerson B',section0_0:'<img> [[1]]'}});
    expect(doc.querySelectorAll('#byline a').length).toBe(2);
    expect(doc.querySelector('img')).toBeNull();
    expect(doc.querySelector('#text p')?.textContent).toContain('<img>');
  });
  it('repairs list markup without losing the next paragraph or image', () => {
    const html = overviewContent('<p>&nbsp;</p><p style="font-size:24px">• First</p><p>• Second</p><p>Body</p><p><img src="/fig.jpg"></p>',document);
    expect(html).toContain('<ul><li>First</li><li>Second</li></ul><p>Body</p>');
    expect(html).toContain('/fig.jpg');
    expect(html).not.toContain('font-size');
  });
});
