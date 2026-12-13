import { Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

type Format = 'pptx' | 'pdf';
const pptxMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

@Component({
  selector: 'app-deck-files',
  standalone: true,
  templateUrl: './deck-files.component.html',
  styleUrl: './deck-files.component.css',
  host: { '(click)': '$event.stopPropagation()', '(keydown)': '$event.stopPropagation()' },
})
export class DeckFilesComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) url = '';
  @Input() name = 'Presentation';
  @Input() filename?: string;
  @Input() googleId?: string;
  @Input() generated = true;
  @Input() compact = false;
  @Input() fr = false;
  @ViewChild('preview') preview!: ElementRef<HTMLDialogElement>;
  @ViewChild('save') save!: ElementRef<HTMLAnchorElement>;

  busy?: Format;
  error = '';
  saved?: Format;
  previewSrc?: SafeResourceUrl;
  readonly links = { pptx: '', pdf: '' };
  private source?: Blob;
  private request?: AbortController;

  constructor(private sanitizer: DomSanitizer) {}

  get googlePdf() {
    return this.googleId && /^[\w-]+$/.test(this.googleId)
      ? 'https://docs.google.com/presentation/d/' + this.googleId + '/export/pdf' : '';
  }

  get canPreview() {
    return typeof navigator !== 'undefined' && navigator.pdfViewerEnabled !== false;
  }

  fileName(format: Format) {
    const stem = (this.filename || this.name).replace(/\.pptx?$/i, '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 150) || 'Presentation';
    const legacy = !this.generated && /\.ppt$/i.test(this.filename || this.name);
    return stem + (format === 'pdf' ? '.pdf' : legacy ? '.ppt' : '.pptx');
  }

  async open(format: Format) {
    if (this.busy) return;
    this.error = '';
    this.saved = undefined;
    this.busy = format;
    const request = this.request = new AbortController();
    try {
      if (!this.links[format]) {
        const [file, renderer] = await Promise.all([
          this.source || this.fetchFile(request),
          format === 'pdf' ? import('./studio-deck-pdf') : undefined,
        ]);
        if (request !== this.request) return;
        this.source = file;
        let output = file;
        if (renderer) {
          output = await renderer.createDeckPdf(file, this.name, request.signal);
          if (request !== this.request) return;
        }
        this.links[format] = URL.createObjectURL(output);
      }
      if (format === 'pdf' && this.canPreview) {
        // Only a local PDF we just created can be embedded, never a document URL.
        this.previewSrc = this.sanitizer.bypassSecurityTrustResourceUrl(this.links.pdf);
        this.preview.nativeElement.showModal();
      } else {
        const link = this.save.nativeElement;
        link.href = this.links[format];
        link.download = this.fileName(format);
        link.click();
        this.saved = format;
      }
    } catch {
      if (request !== this.request) return;
      request.abort();
      this.error = this.source && format === 'pdf'
        ? (this.fr ? 'PDF indisponible. Téléchargez le PowerPoint.' : 'Couldn’t prepare this PDF. You can still download the PowerPoint.')
        : (this.fr ? 'Fichier inaccessible. Réessayez ou utilisez le lien direct.' : 'Couldn’t fetch the file. Retry or use the direct link.');
    } finally {
      if (request === this.request) this.busy = undefined;
    }
  }

  private async fetchFile(request: AbortController) {
    const timer = window.setTimeout(() => request.abort(), 45000);
    try {
      const response = await fetch(this.url, { signal: request.signal, referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!response.ok) throw new Error('Presentation unavailable');
      const blob = await response.blob();
      const bytes = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
      const zip = bytes[0] === 80 && bytes[1] === 75 && bytes[2] === 3 && bytes[3] === 4;
      const legacy = !this.generated && bytes[0] === 0xd0 && bytes[1] === 0xcf;
      if (!zip && !legacy) throw new Error('Invalid presentation');
      return blob.slice(0, blob.size, zip ? pptxMime : 'application/vnd.ms-powerpoint');
    } finally {
      clearTimeout(timer);
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['url'] && !changes['url'].firstChange) this.clear();
  }

  ngOnDestroy() { this.clear(); }

  private clear() {
    this.request?.abort();
    this.request = undefined;
    this.busy = undefined;
    this.source = undefined;
    this.saved = undefined;
    this.previewSrc = undefined;
    this.error = '';
    this.preview?.nativeElement.close();
    for (const link of Object.values(this.links)) if (link) URL.revokeObjectURL(link);
    this.links.pdf = this.links.pptx = '';
  }
}
