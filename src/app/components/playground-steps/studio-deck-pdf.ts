import { strFromU8, unzipSync } from 'fflate';
import jsPDF, { GState } from 'jspdf';
import { studioPhoto } from './studio-content';

// Renderer for the small, fixed vocabulary in createPowerPointDeck. Uploaded
// Office files and native Google Slides exports have separate download paths.
const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const points = (node: Element, attr: string) => Number(node.getAttribute(attr)) / 12700;
const child = (node: Element, tag: string) => Array.from(node.children).find(el => el.localName === tag);
function find(node: Element, tag: string) {
  const el = node.getElementsByTagNameNS('*', tag)[0];
  if (!el) throw new Error('Missing slide element ' + tag);
  return el;
}

function fill(node?: Element) {
  const solid = node && child(node, 'solidFill');
  const rgb = solid && child(solid, 'srgbClr');
  const value = rgb?.getAttribute('val');
  if (!rgb || !value || !/^[0-9a-f]{6}$/i.test(value)) return;
  const opacity = Number(child(rgb, 'alpha')?.getAttribute('val') ?? 100000) / 100000;
  return { color: '#' + value, opacity };
}

type Box = { x: number; y: number; w: number; h: number };

function drawText(pdf: jsPDF, body: Element, {x, y, w, h}: Box) {
  const text = Array.from(body.getElementsByTagNameNS('*', 'p'), p =>
    Array.from(p.getElementsByTagNameNS('*', 't'), t => t.textContent).join('')
  ).join('\n').trim();
  if (!text) return;
  if (w <= 0 || h <= 0 || text.length > 4000) throw new Error('Invalid slide text');
  const run = find(body, 'rPr');
  const bold = run.getAttribute('b') === '1';
  const italic = run.getAttribute('i') === '1';
  const color = fill(run)?.color || '#0f172a';
  const align = child(find(body, 'p'), 'pPr')?.getAttribute('algn');
  const alignment = align === 'ctr' ? 'center' : align === 'r' ? 'right' : 'left';
  const left = x + (alignment === 'center' ? w / 2 : alignment === 'right' ? w : 0);
  pdf.setFont('helvetica', bold ? 'bold' : italic ? 'italic' : 'normal').setTextColor(color);
  let size = Math.min(72, Number(run.getAttribute('sz')) / 100 || 14, h / 1.15);
  let lines: string[];
  // A PowerPoint text box can request shrink-to-fit. Respect both dimensions.
  while (true) {
    pdf.setFontSize(size);
    lines = pdf.splitTextToSize(text, w);
    if (lines.length * 1.15 * size <= h || size <= 3) break;
    size *= .95;
  }
  const top = y + (h - lines.length * size * 1.15) / 2;
  if (!/[^\x00-\xff–—‘’“”•…€]/.test(text)) {
    pdf.text(lines, left, top + .91 * size, { align: alignment, lineHeightFactor: 1.15 });
    return;
  }
  // Built-in PDF fonts only support WinAnsi. Let the browser shape other scripts.
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * 3);
  canvas.height = Math.ceil(h * 3);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(3, 3);
  ctx.font = (bold ? 'bold ' : italic ? 'italic ' : '') + size + 'px sans-serif';
  ctx.textAlign = alignment;
  ctx.fillStyle = color;
  lines.forEach((line, i) => ctx.fillText(line, left - x, top - y + size * (.91 + 1.15 * i), w));
  pdf.addImage(canvas, 'PNG', x, y, w, h);
}

function drawShape(pdf: jsPDF, props: Element, { x, y, w, h }: Box) {
  const paint = fill(props);
  const line = child(props, 'ln');
  const stroke = fill(line);
  if (!paint && !stroke) return;
  pdf.saveGraphicsState();
  if (paint) pdf.setFillColor(paint.color);
  if (stroke && line) pdf.setDrawColor(stroke.color).setLineWidth(points(line, 'w') || 1);
  pdf.setGState(new GState({ opacity: paint?.opacity ?? 1, 'stroke-opacity': stroke?.opacity ?? 1 }));
  const style = paint ? stroke ? 'FD' : 'F' : 'S';
  const geom = find(props, 'prstGeom');
  switch (geom.getAttribute('prst')) {
    case 'line': pdf.line(x, y, x + w, y + h); break;
    case 'ellipse': pdf.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, style); break;
    case 'roundRect': {
      const adjustment = geom.getElementsByTagNameNS('*', 'gd')[0]?.getAttribute('fmla');
      const r = Math.min(w, h) * (Number(adjustment?.split(' ')[1]) || 8000) / 100000;
      pdf.roundedRect(x, y, w, h, r, r, style);
      break;
    }
    case 'rect': pdf.rect(x, y, w, h, style); break;
    default: throw new Error('Unsupported deck shape');
  }
  pdf.restoreGraphicsState();
}

export async function createDeckPdf(source: Blob, title: string, signal: AbortSignal) {
  // Only extract local slide content. Never follow remote relationships, read
  // notes, or include macros, embedded documents or the storage access token.
  if (source.size > 32 * 1024 * 1024) throw new Error('Deck too large');
  let remaining = 48 * 1024 * 1024;
  const files = unzipSync(new Uint8Array(await source.arrayBuffer()), {
    filter: entry => {
      if (!/^ppt\/(?:(?:_rels\/)?presentation\.xml(?:\.rels)?|slides\/(?:_rels\/)?slide\d+\.xml(?:\.rels)?|media\/[\w-]+\.(?:jpe?g|png))$/i.test(entry.name)) return false;
      remaining -= entry.originalSize;
      if (remaining < 0 || entry.originalSize > 6 * 1024 * 1024) throw new Error('Deck item too large');
      return true;
    },
  });
  function xml(path: string) {
    const data = files['ppt/' + path];
    if (!data) throw new Error('Missing slide data');
    const value = strFromU8(data);
    if (/<!DOCTYPE/i.test(value)) throw new Error('Unexpected XML declaration');
    return new DOMParser().parseFromString(value, 'application/xml').documentElement;
  }
  function target(rels: Element, id: string | null) {
    const match = Array.from(rels.children).find(el => el.getAttribute('Id') === id);
    return match?.getAttribute('Target') || '';
  }

  const root = xml('presentation.xml');
  const rels = xml('_rels/presentation.xml.rels');
  const slides = Array.from(find(root, 'sldIdLst').children);
  const extent = find(root, 'sldSz');
  const width = points(extent, 'cx'), height = points(extent, 'cy');
  if (!slides.length || slides.length > 30 || width !== 960 || height !== 540) throw new Error('Unknown deck layout');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [width, height], compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title, author: 'Global Solutions Lab' });

  for (const [index, id] of slides.entries()) {
    signal.throwIfAborted();
    const path = target(rels, id.getAttributeNS(relNS, 'id'));
    if (!/^slides\/slide\d+\.xml$/.test(path)) throw new Error('Invalid slide path');
    const slide = find(xml(path), 'cSld');
    const bg = child(slide, 'bg');
    if (index) pdf.addPage();
    pdf.setFillColor((bg && fill(find(bg, 'bgPr'))?.color) || '#ffffff').rect(0, 0, width, height, 'F');
    const shapes = Array.from(find(slide, 'spTree').children);
    if (!shapes.some(el => child(el, 'txBody')) || shapes.length > 250) throw new Error('Invalid slide');
    for (const shape of shapes) {
      if (['nvGrpSpPr', 'grpSpPr'].includes(shape.localName)) continue;
      const props = child(shape, 'spPr');
      if (!props) throw new Error('Unsupported slide object');
      const transform = find(props, 'xfrm');
      const off = find(transform, 'off'), ext = find(transform, 'ext');
      const x = points(off, 'x'), y = points(off, 'y'), w = points(ext, 'cx'), h = points(ext, 'cy');
      if (![x,y,w,h].every(v => Math.abs(v) <= 1024)) throw new Error('Invalid slide dimensions');
      if (shape.localName === 'pic') {
        const images = xml(path.replace('slides/', 'slides/_rels/') + '.rels');
        const src = target(images, find(shape, 'blip').getAttributeNS(relNS, 'embed'));
        const bytes = src.startsWith('../media/') && files['ppt/' + src.slice(3)];
        if (!bytes) throw new Error('Missing slide image');
        const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
        try {
          const photo = await studioPhoto(url, 1280);
          if (!photo) throw new Error('Unreadable slide image');
          pdf.addImage(photo.data, 'JPEG', x, y, w, h);
        } finally {
          URL.revokeObjectURL(url);
        }
      } else {
        drawShape(pdf, props, {x, y, w, h});
        const body = child(shape, 'txBody');
        if (body) drawText(pdf, body, {x, y, w, h});
      }
    }
  }
  return pdf.output('blob');
}
