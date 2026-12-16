import { DOCUMENT } from '@angular/common';
import { inject, Pipe, PipeTransform } from '@angular/core';

// CKEditor saves inline text-align. Angular strips inline styles from HTML
// bindings, so carry only these four alignment values into the rendered copy.
const alignments = new Map([
  ['left', 'text-left'], ['center', 'text-center'],
  ['right', 'text-right'], ['justify', 'text-justify'],
]);

export function preserveTextAlignment(root: DocumentFragment): void {
  root.querySelectorAll<HTMLElement>('[style],[align]').forEach(node => {
    const value = node.style?.textAlign || node.getAttribute('align')?.toLowerCase();
    const alignment = value && alignments.get(value);
    if (alignment) node.classList.add(alignment);
  });
}

export function copyTextAlignment(source: HTMLElement, target: HTMLElement): void {
  for (const alignment of alignments.values()) {
    if (source.classList.contains(alignment)) target.classList.add(alignment);
  }
}

@Pipe({ name: 'solutionAlignment', standalone: true })
export class SolutionAlignmentPipe implements PipeTransform {
  private document = inject(DOCUMENT);

  transform(html: string): string {
    if (!/text-align|\balign\s*=/i.test(html)) return html;
    const template = this.document.createElement('template');
    template.innerHTML = html;
    preserveTextAlignment(template.content);
    return template.innerHTML;
  }
}
