import { TestBed } from '@angular/core/testing';
import { strToU8, zipSync } from 'fflate';
import { DeckFilesComponent } from './deck-files.component';
import { createDeckPdf } from './studio-deck-pdf';

function sampleDeck() {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const slide = (title: string) => strToU8(
    '<sld><cSld><spTree><sp><spPr><xfrm><off x="360000" y="360000"/>' +
    '<ext cx="9000000" cy="600000"/></xfrm></spPr><txBody><p><r><rPr sz="1600"/>' +
    '<t>' + title + '</t></r></p></txBody></sp></spTree></cSld></sld>');
  const bytes = zipSync({
    'ppt/presentation.xml': strToU8('<presentation xmlns:r="' + rel + '"><sldIdLst>' +
      '<sldId r:id="r1"/><sldId r:id="r2"/></sldIdLst><sldSz cx="12192000" cy="6858000"/></presentation>'),
    'ppt/_rels/presentation.xml.rels': strToU8('<Relationships>' +
      '<Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>'),
    'ppt/slides/slide1.xml': slide('Overview'),
    'ppt/slides/slide2.xml': slide('Évaluation'),
  });
  return new Blob([new Uint8Array(bytes)]);
}

describe('Studio deck files', () => {
  function setup() {
    const fixture = TestBed.createComponent(DeckFilesComponent);
    fixture.componentRef.setInput('url', 'https://example.org/strategy.pptx');
    fixture.componentRef.setInput('name', 'Strategy');
    fixture.detectChanges();
    return { fixture, files: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
  }

  it('makes one PDF page per saved slide and rejects damaged files', async () => {
    const signal = new AbortController().signal;
    const pdf = await createDeckPdf(sampleDeck(), 'Strategy', signal);
    expect(pdf.type).toBe('application/pdf');
    expect((await pdf.text()).match(/\/Type\s*\/Page\b/g)?.length).toBe(2);
    await expectAsync(createDeckPdf(new Blob(['error']), 'Strategy', signal)).toBeRejected();
  });

  it('downloads once for both formats, allows Save PDF, and drops stale links on change', async () => {
    const { fixture, files, root } = setup();
    spyOnProperty(files, 'canPreview').and.returnValue(true);
    const fetch = spyOn(window, 'fetch').and.resolveTo(new Response(sampleDeck()));
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    await Promise.all([files.open('pptx'), files.open('pptx')]);
    expect(click).toHaveBeenCalledTimes(1);
    expect(files.links.pptx).toMatch(/^blob:/);
    await files.open('pdf');
    fixture.detectChanges();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(root.querySelector('dialog')!.open).toBeTrue();
    const link = root.querySelector<HTMLAnchorElement>('dialog a')!;
    expect(link.download).toBe('Strategy.pdf');
    expect(link.href).toMatch(/^blob:/);
    link.removeAttribute('href');
    expect(link.dispatchEvent(new Event('click', {bubbles: true, cancelable: true}))).toBeTrue();
    const revoke = spyOn(URL, 'revokeObjectURL').and.callThrough();
    fixture.componentRef.setInput('url', 'https://example.org/next.pptx');
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(root.querySelector('dialog')!.open).toBeFalse();
    expect(files.links.pdf).toBe('');
  });

  it('shows a retry path for errors and supports a browser without a PDF viewer', async () => {
    const { fixture, files, root } = setup();
    spyOnProperty(files, 'canPreview').and.returnValue(false);
    spyOn(window, 'fetch').and.returnValues(
      Promise.resolve(new Response('Unavailable', {status: 503})),
      Promise.resolve(new Response('<html>sign in</html>')),
      Promise.resolve(new Response(sampleDeck())),
    );
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    await files.open('pptx');
    fixture.detectChanges();
    expect(root.querySelector('[role=status] a')?.getAttribute('href')).toBe(files.url);
    await files.open('pptx');
    expect(click).not.toHaveBeenCalled();
    await files.open('pdf');
    expect(click).toHaveBeenCalledTimes(1);
    expect(files.saved).toBe('pdf');
    expect(files.error).toBe('');
  });

  it('keeps uploaded legacy PowerPoint files out of the Studio renderer', () => {
    const { fixture, files, root } = setup();
    fixture.componentRef.setInput('generated', false);
    fixture.componentRef.setInput('filename', 'Existing.ppt');
    fixture.detectChanges();
    expect(files.fileName('pptx')).toBe('Existing.ppt');
    expect(root.querySelectorAll('.formats button').length).toBe(1);
  });
});
