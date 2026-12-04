// Refreshes data/gsl-reports-raw.json.gz from the Global Solutions Database.
//
// The reports are PDFs on designsciencelab.com. Open
// https://designsciencelab.com/global-solutions-database/ in a browser, paste
// this into the developer console, and it downloads gsl-reports-raw.json.gz:
// the text of every report, with each piece's position, size and font, which
// is what tools/parse.py needs to rebuild headings, paragraphs and notes.
// Then: move the file into solutions/data/ and run tools/parse.py and
// tools/normalize.py from the solutions/ folder.
(async () => {
  const lib = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.worker.min.mjs';
  const ns = document.querySelector('input[name=rest_namespace]').value;
  const up = document.querySelector('input[name=upload_path]').value;
  const fd = new FormData(document.forms.filter_file);
  const list = (await (await fetch(`${ns}pdf_file?${new URLSearchParams(fd)}`)).json()).data;
  const out = [];
  async function one(d) {
    const media = (d.media || [])[0];
    const rec = { id: d.id, title: d.title, author: (d.author || [''])[0], published: (d.published || [''])[0], media: media || null, pages: [] };
    out.push(rec);
    if (!media) return;
    const doc = await lib.getDocument(`${up}/${media}`).promise;
    rec.numPages = doc.numPages;
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const vp = p.getViewport({ scale: 1 });
      await p.getOperatorList(); // loads the fonts, so their real names are known
      const c = await p.getTextContent();
      const fonts = {};
      const r = (n) => Math.round(n * 10) / 10;
      const items = c.items.filter((it) => it.str !== undefined).map((it) => {
        if (fonts[it.fontName] === undefined) { try { fonts[it.fontName] = p.commonObjs.get(it.fontName)?.name || ''; } catch { fonts[it.fontName] = ''; } }
        return { s: it.str, x: r(it.transform[4]), y: r(vp.height - it.transform[5]), h: r(Math.abs(it.transform[3])), w: r(it.width), f: fonts[it.fontName], e: it.hasEOL ? 1 : 0 };
      });
      rec.pages.push({ w: Math.round(vp.width), h: Math.round(vp.height), items });
    }
  }
  const queue = [...list];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()).catch((e) => console.warn(e)); }));
  out.sort((a, b) => a.id - b.id);
  const blob = await new Response(new Blob([JSON.stringify(out)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'gsl-reports-raw.json.gz' });
  document.body.append(a);
  a.click();
  console.log(`Saved ${out.length} reports.`);
})();
