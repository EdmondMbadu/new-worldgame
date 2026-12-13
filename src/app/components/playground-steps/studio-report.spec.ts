import { formatStudioReport } from './studio-report';

describe('Studio report reader', () => {
  function render(value: string, type?: string) {
    const output = formatStudioReport(value, type);
    const template = document.createElement('template');
    template.innerHTML = output.html;
    return { root: template.content, sections: output.sections };
  }

  it('uses the same section order for the contents menu and the document', () => {
    const {root, sections} = render('Opening paragraph\nWhy now:\n- Power\n- Water\n## Partnerships\n1. Clinics\n2. Schools\nNext steps:\nFinal paragraph');
    expect(sections).toEqual(['Why now', 'Partnerships', 'Next steps']);
    expect(Array.from(root.querySelectorAll('h2'), h => h.textContent)).toEqual(sections);
    expect(root.querySelectorAll('ul li').length).toBe(2);
    expect(root.querySelectorAll('ol li').length).toBe(2);
    expect(root.lastElementChild?.textContent).toBe('Final paragraph');
  });

  it('preserves tables, source links and interleaved numbered actions', () => {
    const {root, sections} = render('3. Master Table\n| Contact | Site |\n| -- | -- |\n| Ana | [Visit](https://example.org/a?b=2&c=3) |\n1. Pay\nLead: Clinic\n2. Train\nAnnex: Verified Source Links\nhttps://example.org/docs.');
    expect(sections).toEqual(['3. Master Table', 'Annex: Verified Source Links']);
    expect(root.querySelectorAll('th').length).toBe(2);
    expect(root.querySelector('td a')?.getAttribute('href')).toBe('https://example.org/a?b=2&c=3');
    expect(root.querySelector('p a')?.getAttribute('href')).toBe('https://example.org/docs');
    expect(root.textContent).toContain('2. Train');
  });

  it('never interprets generated markup or loads embedded resources', () => {
    const {root} = render('<img src="https://example.org/track"><script>alert(1)</script>\n[Open](javascript:alert(1))\nRead https://example.org/a" onclick="alert(1)');
    expect(root.querySelector('img,script,[onclick]')).toBeNull();
    expect(root.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(root.textContent).toContain('<img');
  });

  it('keeps the overview and builds a complete impact canvas from the named fields', () => {
    const {root} = render('Executive Overview:\nClinic pilot\nYour Venture: Solar\nKey Partners:\nClinics\nIntended Impact:\nLonger opening hours', 'business-model-canvas');
    expect(root.querySelector('p')?.textContent).toBe('Clinic pilot');
    expect(root.querySelectorAll('tbody tr').length).toBe(3);
    expect(root.querySelector('tbody tr:last-child td:last-child')?.textContent).toBe('Longer opening hours');
  });
});
