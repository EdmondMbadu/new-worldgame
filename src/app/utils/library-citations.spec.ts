import {
  libraryTextForEditor,
  protectLibraryCitations,
  sanitizeLibrarySources,
  stripLibraryTags,
} from './library-citations';

describe('library citations', () => {
  const sources = sanitizeLibrarySources([
    {
      n: 2,
      id: 'e4c:jain',
      title: 'Jain "Drip" Kit',
      collection: 'e4c',
      collectionName: 'Engineering for Change',
      url: 'https://globalsolutionlab.com/solutions/e4c/water/#jain',
      originalUrl: 'http://not-https.example',
    },
    {
      n: 1,
      id: 'gsl:1',
      title: 'Solar Irrigation',
      section: 'Strategy',
      collection: 'gsl',
      collectionName: 'Global Solutions Lab',
      url: 'https://globalsolutionlab.com/solutions/solar/#strategy',
    },
    { n: 3, title: 'Unsafe', url: 'javascript:alert(1)' },
    { n: 0, title: 'No number', url: 'https://example.org' },
  ])!;

  it('keeps only well-formed https entries, in citation order', () => {
    expect(sources.map((s) => s.n)).toEqual([1, 2]);
    expect(sources[1].originalUrl).toBeUndefined();
    expect(sanitizeLibrarySources('nope')).toBeUndefined();
    expect(sanitizeLibrarySources([])).toBeUndefined();
  });

  it('turns tags into numbered links after formatting, dropping unknown ones', () => {
    const text = 'Pumps help [L1]. Kits save water [L2][L1] and [see](https://a.org)[L2]. Odd [L9].';
    const p = protectLibraryCitations(text, sources);
    expect(p.text).not.toContain('[L');
    const formatted = p.text.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2">$1</a>');
    const html = p.restore(formatted);
    expect(html).toContain('<a href="https://a.org">see</a><sup class="lib-cites">');
    expect((html.match(/class="lib-cite"/g) || []).length).toBe(4);
    expect(html).toContain('title="Engineering for Change: Jain &quot;Drip&quot; Kit"');
    expect(html).toContain('Odd.');
  });

  it('removes tags for copying and lists entries for the editor', () => {
    expect(stripLibraryTags('Pumps help [L1]. Kits [L2, L3].')).toBe('Pumps help. Kits.');
    const editor = libraryTextForEditor('Pumps help [L1]. Kits [L2][L1].', sources);
    expect(editor).toContain('Pumps help [1]. Kits [2, 1].');
    expect(editor).toContain(
      '1. [Solar Irrigation — Strategy](https://globalsolutionlab.com/solutions/solar/#strategy) (Global Solutions Lab)'
    );
    expect(libraryTextForEditor('No tags.', undefined)).toBe('No tags.');
  });
});
