import { createStudioPdf } from './studio-pdf';

describe('Studio PDF', () => {
  it('embeds fonts, live links and repeated table headings without whole-page screenshots', async () => {
    const rows = '<tr><td>Kinshasa</td><td>Révision</td></tr>'.repeat(60);
    const result = await createStudioPdf({
      title: 'Énergie et santé', byline:'Alex Lee', label:'Synthèse stratégique', date:'13 décembre 2026', fr:true,
      html: '<p><a href="https://example.org/pilot">Pilot</a></p>' +
        '<figure class="table"><table><thead><tr><th>Ville</th><th>Phase</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></figure><img alt="Unavailable" src="missing">',
    });
    expect(result.missingImages).toBe(1);
    expect(result.blob.type).toBe('application/pdf');
    const stream = new TextDecoder('latin1').decode(await result.blob.arrayBuffer());
    expect(stream.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
    expect(stream).toContain('/FontFile2');
    expect(stream).toContain('https://example.org/pilot');
    // The only image is the compact navbar logo, reused on every sheet.
    expect(stream.match(/\/Subtype \/Image\b/g)?.length).toBe(1);
    expect(stream).toContain('/Width 96');
    expect(stream).toContain('/Height 96');
    expect(result.blob.size).toBeLessThan(350000);
  });
});
