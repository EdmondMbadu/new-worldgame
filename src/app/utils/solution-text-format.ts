import { DOCUMENT } from '@angular/common';
import { inject, Pipe, PipeTransform } from '@angular/core';
import fonts from './solution-fonts.json';

// Only approved values become CSS classes. Angular still sanitizes the HTML.
const alignments = new Map([
  ['left', 'text-left'], ['center', 'text-center'],
  ['right', 'text-right'], ['justify', 'text-justify'],
]);

function firstFace(stack: string): string {
  return stack.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
}

const faces = new Map(Object.entries(fonts.families).map(([id, stack]) => [firstFace(stack), `font-gsl-${id}`]));

export function preserveTextFormatting(root: DocumentFragment): void {
  root.querySelectorAll<HTMLElement>('[style],[align]').forEach(node => {
    const value = node.style?.textAlign || node.getAttribute('align')?.toLowerCase();
    const alignment = value && alignments.get(value);
    if (alignment) node.classList.add(alignment);
    if (node.tagName !== 'SPAN') return;
    const face = node.style.fontFamily && faces.get(firstFace(node.style.fontFamily));
    if (face) node.classList.add(face);
    const size = /^(\d+)pt$/.exec(node.style.fontSize);
    if (size && +size[1] >= fonts.min && +size[1] <= fonts.max) node.classList.add(`text-[${+size[1]}pt]`);
  });
}

export function copyTextAlignment(source: HTMLElement, target: HTMLElement): void {
  for (const alignment of alignments.values()) {
    if (source.classList.contains(alignment)) target.classList.add(alignment);
  }
}

@Pipe({ name: 'solutionFormatting', standalone: true })
export class SolutionFormattingPipe implements PipeTransform {
  private document = inject(DOCUMENT);

  transform(html: string): string {
    if (!/text-align|\balign\s*=|font-(size|family)/i.test(html)) return html;
    const template = this.document.createElement('template');
    template.innerHTML = html;
    preserveTextFormatting(template.content);
    return template.innerHTML;
  }
}
