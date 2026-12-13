import jsPDF from 'jspdf';
import { prepareStudioContent, studioLogo } from './studio-content';

interface StudioDocument {
  title: string;
  label: string;
  date: string;
  byline: string;
  html: string;
  fr: boolean;
  concise?: boolean;
}

const faces = {
  display: 'LabDisplay',
  sans: 'LabSans',
  body: 'LabText',
  bold: 'LabText-Bold',
  italic: 'LabText-Italic',
};
type Face = keyof typeof faces;
type Run = { text: string; face?: Face; url?: string };
type Part = Run & { width: number; bitmap: boolean };
type Line = Part[];
const ink = '#182D2A', body = '#253430', muted = '#536861', teal = '#11695D', hairline = '#CBD8D3';
const left = 66, width = 480, right = left + width, top = 76, bottom = 724;

// Cache the static font data, never a document or its per-export font subsets.
const fontData = new Map<string, string>();
async function readFont(file: string) {
  const cached = fontData.get(file);
  if (cached) return cached;
  const response = await fetch('/assets/fonts/solution-reader/' + file);
  if (!response.ok) throw new Error('Could not load ' + file);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const encoded = btoa(binary);
  fontData.set(file, encoded);
  return encoded;
}

async function installFonts(pdf: jsPDF) {
  await Promise.all(Object.entries(faces).map(async ([key, face]) => {
    const file = face + '.ttf';
    pdf.addFileToVFS(file, await readFont(file));
    pdf.addFont(file, key, 'normal');
  }));
}

// Keep HTML inert. Only explicit text formatting, web links and images become PDF content.
function inline(node: Node, face?: Face, url?: string): Run[] {
  if (node.nodeType === Node.TEXT_NODE) return [{ text: (node.textContent || '').replace(/\s+/g, ' '), face, url }];
  if (!(node instanceof Element) || node.matches('script,style,template,noscript')) return [];
  if (node.matches('br')) return [{ text: '\n' }];
  if (node.matches('strong,b')) face = 'bold';
  if (node.matches('em,i')) face = 'italic';
  if (node.matches('a')) {
    const href = node.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) url = href;
  }
  const parts = Array.from(node.childNodes).flatMap(child => inline(child, face, url));
  if (node.matches('p,div,li') && node.nextElementSibling) parts.push({text:'\n'});
  return parts;
}

/** Typeset directly in PDF points. Only photos and glyphs absent from our Latin fonts need pixels. */
export async function createStudioPdf(doc: StudioDocument): Promise<{ blob: Blob; missingImages: number }> {
  const pdf = new jsPDF({unit: 'pt', format: 'letter', compress: true, putOnlyUsedFonts: true});
  pdf.setProperties({title: doc.title, author: doc.byline, subject: doc.label, creator: 'Global Solutions Lab'});
  const [{root, photos, missingImages}, logo] = await Promise.all([
    prepareStudioContent(doc.html), studioLogo(), installFonts(pdf),
  ]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  // Leave more room for the content in an executive summary. Long summaries
  // still flow onto additional pages without shrinking or dropping any text.
  const compact = doc.concise;
  const bodySize = compact ? 11 : 11.5;
  const bodyLeading = compact ? 15.4 : 17.3;
  let y = top;
  const page = () => { pdf.addPage(); y = top; };
  const ensure = (height: number) => { if (y > top && y + height > bottom) page(); };
  const font = (face: Face, size: number) => pdf.setFont(face, 'normal').setFontSize(size);
  const rule = (at: number, color = hairline) => pdf.setDrawColor(color).setLineWidth(.65).line(left, at, right, at);
  const text = (value: string, x: number, at: number, face: Face, size: number, color: string) =>
    font(face, size).setTextColor(color).text(value, x, at);

  // One wrapping pass retains the bold, italic and link runs across page boundaries.
  function wrap(runs: Run[], available: number, face: Face, size: number) {
    const lines: Line[] = [[]];
    let x = 0;
    let space = false;
    const newline = () => { lines.push([]); x = 0; space = false; };
    for (const run of runs) {
      const style = run.face ?? face;
      font(style, size);
      const metrics = pdf.getFont().metadata;
      const measure = (value: string, bitmap: boolean) => {
        if (!bitmap) return pdf.getTextWidth(value);
        ctx.font = size + 'px serif';
        return ctx.measureText(value).width;
      };
      const put = (word: string, bitmap: boolean) => {
        const w = measure(word, bitmap);
        const gap = space ? pdf.getTextWidth(' ') : 0;
        if (x && x + gap + w > available) newline();
        const line = lines[lines.length - 1];
        const previous = line[line.length - 1];
        if (space && previous) {
          previous.text += ' ';
          previous.width += gap;
          x += gap;
        }
        if (previous && !bitmap && !previous.bitmap && previous.face === style && previous.url === run.url) {
          previous.text += word;
          previous.width += w;
        } else {
          line.push({ text: word, face: style, url: run.url, width: w, bitmap });
        }
        x += w;
        space = false;
      };
      for (const token of run.text.normalize('NFC').split(/(\s+)/u)) {
        if (!token) continue;
        if (/^\s/.test(token)) {
          if (token.includes('\n')) newline();
          else space = x > 0;
          continue;
        }
        const bitmap = /[^ -~]/.test(token) && Array.from(token).some(ch => !metrics.characterToGlyph(ch.codePointAt(0)));
        if (measure(token, bitmap) <= available) put(token, bitmap);
        else for (const ch of token) put(ch, bitmap);
      }
    }
    while (lines.length && !lines[lines.length - 1].length) lines.pop();
    return lines;
  }

  function drawLine(line: Line, x: number, baseline: number, size: number, color: string) {
    for (const part of line) {
      const fill = part.url ? teal : color;
      if (!part.bitmap) text(part.text, x, baseline, part.face!, size, fill);
      else {
        canvas.width = Math.ceil((part.width + 2) * 3);
        canvas.height = Math.ceil(size * 1.6 * 3);
        ctx.scale(3, 3);
        ctx.fillStyle = fill;
        ctx.font = size + 'px serif';
        ctx.fillText(part.text, 0, size * 1.12);
        pdf.addImage(canvas, 'PNG', x, baseline - size * 1.12, canvas.width / 3, canvas.height / 3);
      }
      if (part.url) {
        pdf.link(x, baseline - size, part.width, size + 3, {url: part.url});
        pdf.setLineWidth(.5).setDrawColor(teal).line(x, baseline + 1.9, x + part.width, baseline + 1.9);
      }
      x += part.width;
    }
  }

  function paragraph(runs: Run[], options: {
    face?: Face; size?: number; leading?: number; color?: string; before?: number; after?: number;
    indent?: number; marker?: string; keep?: number; quote?: boolean;
  } = {}) {
    const {face = 'body', size = bodySize, leading = bodyLeading, color = body, before = 0,
      after = compact ? 6 : 8, indent = 0, keep = 0} = options;
    const lines = wrap(runs, width - indent, face, size);
    if (!lines.length) return;
    const first = (keep || lines.length === 3 ? lines.length : Math.min(lines.length, 2)) * leading + keep;
    ensure(before + Math.min(bottom - top, first));
    if (y > top) y += before;
    if (options.marker) text(options.marker, left + indent - 19, y + size, 'sans', 10, teal);
    for (const [i, line] of lines.entries()) {
      // Avoid leaving a single line at the top of the following page.
      ensure(leading * (i === lines.length - 2 ? 2 : 1));
      if (options.quote) pdf.setDrawColor(teal).setLineWidth(1.5).line(left + 2, y, left + 2, y + leading);
      drawLine(line, left + indent, y + size, size, color);
      y += leading;
    }
    y += after;
  }

  function picture(image: Element, caption = '') {
    const item = photos.get(image.getAttribute('src') || '');
    if (!item) {
      const alt = caption || image.getAttribute('alt') || '';
      paragraph([{text: [doc.fr ? 'Image indisponible' : 'Image unavailable', alt].filter(Boolean).join(' · ')}],
        {face:'italic', color:muted});
      return;
    }
    const scale = Math.min(1, width / item.w, 338 / item.h);
    const w = item.w * scale, h = item.h * scale;
    const captionHeight = wrap([{text: caption}], width, 'sans', 9).length * 13;
    ensure(h + captionHeight + 20);
    if (y > top) y += 5;
    pdf.addImage(item.data, 'JPEG', left + (width - w) / 2, y, w, h);
    y += h + 6;
    if (caption) paragraph([{text: caption}], {face:'sans', size:9, leading:13, color:muted, after:7});
    y += 6;
  }

  function table(element: HTMLTableElement) {
    const rows = Array.from(element.rows);
    const count = Math.max(0, ...rows.map(r => Array.from(r.cells).reduce((n,c) => n + c.colSpan, 0)));
    if (!count) return;
    const cellWidth = width / count, pad = Math.min(8, cellWidth / 6), leading = 13;
    const data = rows.map(row => {
      const heading = row.parentElement?.tagName === 'THEAD' || Array.from(row.cells).every(c => c.tagName === 'TH');
      const cells = Array.from(row.cells, cell => {
        const w = cell.colSpan * cellWidth;
        return {w, lines: wrap(inline(cell), w - pad * 2, 'sans', 9.5)};
      });
      return {heading, cells, lines: Math.max(1, ...cells.map(c => c.lines.length))};
    });
    const header = data[0]?.heading && data[0].lines < 8 ? data[0] : null;
    const height = (lines: number) => lines * leading + 14;
    const draw = (row: typeof data[number], start: number, n: number) => {
      if (row.heading) pdf.setFillColor('#EAF2EF').rect(left, y, width, height(n), 'F');
      let x = left;
      for (const cell of row.cells) {
        cell.lines.slice(start, start + n).forEach((line, i) =>
          drawLine(line, x + pad, y + 16 + leading * i, 9.5, row.heading ? teal : ink));
        x += cell.w;
      }
      y += height(n);
      rule(y);
    };
    ensure((header ? height(header.lines) : 0) + height(2));
    rule(y);
    for (const row of data) {
      let start = 0;
      while (start < row.lines) {
        const leftInRow = row.lines - start;
        const onNewPage = bottom - top - (header ? height(header.lines) : 0);
        if (bottom - y < Math.min(onNewPage, height(leftInRow))) {
          page();
          if (header && row !== header) draw(header, 0, header.lines);
        }
        const n = Math.min(leftInRow, Math.floor((bottom - y - 14) / leading));
        draw(row, start, n);
        start += n;
      }
    }
    y += 14;
  }

  function content(node: Node, depth = 0) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent?.trim()) paragraph(inline(node));
      return;
    }
    if (!(node instanceof Element) || node.matches('script,style,template,noscript')) return;
    const title = node.textContent?.trim() || '';
    if (node.matches('h1[data-step]')) {
      const step = node.getAttribute('data-step');
      const firstQuestion = node.nextElementSibling;
      const promptLines = firstQuestion?.hasAttribute('data-question') ?
        wrap([{text:firstQuestion.textContent || ''}], width - 31, 'sans', 10).length : 0;
      ensure(118 + Math.min(14, promptLines) * 14);
      if (y > top) y += 12;
      pdf.outline.add(null, title, {pageNumber:pdf.getNumberOfPages()});
      text('0' + step, left, y + 18, 'sans', 11, teal);
      paragraph([{text: title.replace(/^[^·]+·\s*/, '')}], {face:'display', indent:31, size:24, leading:29, color:ink, after:9, keep:66});
    } else if (node.hasAttribute('data-question')) {
      const number = node.getAttribute('data-question') || '';
      const prompt = title.slice(number.length).trim();
      const lines = wrap([{text:prompt}], width - 31, 'sans', 10);
      ensure(lines.length * 14 + 46);
      if (y > top) y += 5;
      text(number, left, y + 10, 'sans', 9, teal);
      paragraph([{text:prompt}], {face:'sans', size:10, leading:14, color:muted, indent:31, after:7, keep:35});
    } else if (node.matches('h1,h2,h3,h4,h5,h6')) {
      const major = node.matches('h1,h2');
      const following = node.nextElementSibling;
      // Keep a short list with its heading when both fit on the next sheet.
      let keep = compact ? 36 : 52;
      if (following?.matches('ul,ol') && following.childElementCount <= 5) {
        const count = Array.from(following.children).reduce((n, li) =>
          n + wrap(inline(li), width - 21, 'body', bodySize).length, 0);
        keep = Math.max(keep, Math.min(count * bodyLeading + following.childElementCount * 4, 155));
      }
      paragraph([{text:title}], {face:major ? 'display' : 'bold', size:major ? (compact ? 19 : 22) : 13,
        leading:major ? (compact ? 23 : 27) : 19, before:compact ? 6 : 10, after:5, color:ink, keep:keep + 6});
    } else if (node.matches('ol,ul')) {
      let index = Number(node.getAttribute('start') || 1);
      for (const li of Array.from(node.children)) {
        const marker = node.matches('ol') ? index++ + '.' : '•';
        const runs = Array.from(li.childNodes).filter(n => !(n instanceof Element && n.matches('ul,ol'))).flatMap(n => inline(n));
        paragraph(runs, {indent: Math.min(9, depth + 1) * 21, marker, after:4});
        for (const child of Array.from(li.children)) if (child.matches('ul,ol,img,figure')) content(child, depth + 1);
      }
      if (!depth) y += 5;
    } else if (node.matches('blockquote')) {
      paragraph(inline(node), {face:'italic', indent:16, quote:true, size:12.5, leading:18.5});
    } else if (node.matches('table')) {
      table(node as HTMLTableElement);
    } else if (node.matches('figure') && node.querySelector('img') && !node.querySelector('table')) {
      picture(node.querySelector('img')!, node.querySelector('figcaption')?.textContent?.trim());
    } else if (node.matches('img')) {
      picture(node);
    } else if (node.matches('hr')) {
      ensure(20); rule(y + 3); y += 17;
    } else if (node.matches('iframe,video,audio')) {
      const url = node.getAttribute('src') || '';
      if (/^https?:\/\//i.test(url)) paragraph([{ text: doc.fr ? 'Voir le média' : 'Open media', url }]);
    } else if (node.querySelector('img,figure,table,blockquote,ul,ol,p,div,h1,h2,h3,h4,video,iframe')) {
      node.childNodes.forEach(child => content(child, depth));
    } else {
      paragraph(inline(node));
    }
  }

  // The first sheet is a title page and the start of the actual document.
  y = compact ? 72 : 92;
  const smallerTitle = compact || doc.title.length > 94;
  paragraph([{text: doc.title}], {face:'display', size:smallerTitle ? 32 : 40,
    leading:smallerTitle ? 36 : 43, color:ink, after:compact ? 6 : 11, keep:52});
  paragraph([{text:[doc.byline,doc.date].filter(Boolean).join('   ·   ')}],
    {face:'sans', size:10.5, leading:15, color:muted, after:18});
  rule(y, teal);
  y += 11;
  let lastYield = performance.now();
  for (const node of Array.from(root.childNodes)) {
    content(node);
    if (performance.now() - lastYield > 35) {
      await new Promise(resolve => window.setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }

  const pages = pdf.getNumberOfPages();
  const footer = wrap([{text:doc.title}], width - 70, 'sans', 9);
  for (let number = 1; number <= pages; number++) {
    pdf.setPage(number);
    // One shared image object across all pages, at 288 dpi in print.
    if (logo) pdf.addImage(logo.data, 'JPEG', left, 29, 24, 24, 'gsl-logo');
    const brandX = left + (logo ? 30 : 0);
    text('Global Solutions ', brandX, 46, 'display', 16, ink);
    text('Lab', brandX + pdf.getTextWidth('Global Solutions '), 46, 'display', 16, teal);
    font('sans', 9.5).setTextColor(muted).text(doc.label, right, 44.5, {align:'right'});
    if (number > 1) rule(60);
    rule(742);
    if (footer.length === 1) drawLine(footer[0], left, 761, 9, muted);
    else text('globalsolutionlab.com', left, 761, 'sans', 9, muted);
    font('sans', 9).setTextColor(ink).text(number + '   /   ' + pages, right, 761, {align:'right'});
  }
  return {blob:pdf.output('blob'), missingImages};
}
