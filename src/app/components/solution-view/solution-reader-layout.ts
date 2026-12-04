import { NgZone } from '@angular/core';
import { prepareReaderContent, ReaderContent, READER_METHOD } from './solution-reader-content';
/** DOM-only reading behavior shared by rich report presentations. */
export class SolutionReaderLayout {
    reading: ReaderContent = { html: '', headings: [], minutes: 1, hasContent: false };
    method: {
        kind: string;
        label: string;
        target?: string;
    }[] = [];
    activeHeading = '';
    pastHeader = false;
    coverFailed = false;
    audioFailed = false;
    private source: string | null = null;
    private body?: HTMLElement;
    private progress?: HTMLElement;
    private bound?: ReaderContent;
    private positions: {
        id: string;
        top: number;
    }[] = [];
    private observer?: ResizeObserver;
    private frame = 0;
    private gutter = '';
    private stopped = false;
    constructor(private document: Document, private zone: NgZone) { }
    start(): void {
        this.gutter = this.document.documentElement.style.scrollbarGutter;
        this.document.documentElement.style.scrollbarGutter = 'stable';
        this.zone.runOutsideAngular(() => {
            this.document.defaultView?.addEventListener('scroll', this.onScroll, { passive: true });
            this.document.defaultView?.addEventListener('resize', this.measure);
        });
    }
    reset(): void {
        this.source = null;
        this.setContent('');
        this.positions = [];
        this.activeHeading = '';
        this.pastHeader = false;
        this.coverFailed = false;
        this.audioFailed = false;
        this.document.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
    }
    setContent(html: string): void {
        if (html === this.source)
            return;
        this.source = html;
        this.reading = prepareReaderContent(html, this.document);
        this.method = READER_METHOD.map(step => ({ ...step, target: this.reading.headings.find(h => h.kind === step.kind)?.id }));
    }
    bind(body?: HTMLElement, progress?: HTMLElement): void {
        this.progress = progress;
        if (body === this.body && this.bound === this.reading)
            return;
        this.body?.removeEventListener('error', this.imageError, true);
        this.observer?.disconnect();
        this.body = body;
        this.bound = this.reading;
        if (!body)
            return;
        for (const { key, id } of this.reading.anchors || []) {
            const target = body.querySelector<HTMLElement>(`.${key}`);
            if (target)
                target.id = id;
        }
        for (const table of Array.from(body.querySelectorAll<HTMLElement>('.reader-table')))
            table.tabIndex = 0;
        body.addEventListener('error', this.imageError, true);
        this.zone.runOutsideAngular(() => {
            if (typeof ResizeObserver !== 'undefined') {
                this.observer = new ResizeObserver(this.measure);
                this.observer.observe(body);
            }
            this.measure();
        });
    }
    jumpTo(id: string, event?: Event, smooth = true): void {
        event?.preventDefault();
        const target = this.document.getElementById(id);
        if (!target)
            return;
        const reduced = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: smooth && !reduced ? 'smooth' : 'instant', block: 'start' });
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
    }
    reportClick(event: MouseEvent): void {
        const link = (event.target as Element).closest('a[href^="#"]');
        if (link) {
            let id = link.getAttribute('href')!.slice(1);
            try {
                id = decodeURIComponent(id);
            }
            catch { }
            this.jumpTo(id, event);
        }
    }
    private imageError = (event: Event): void => {
        const image = event.target as HTMLImageElement;
        if (image.tagName !== 'IMG')
            return;
        image.classList.add('reader-image-broken');
        image.alt = image.alt || 'Report image unavailable';
    };
    private measure = (): void => {
        const scroll = this.document.defaultView?.scrollY || 0;
        this.positions = this.reading.headings.map(h => ({ id: h.id, top: (this.document.getElementById(h.id)?.getBoundingClientRect().top || 0) + scroll }));
        this.onScroll();
    };
    private onScroll = (): void => {
        const view = this.document.defaultView;
        if (!view || this.frame || this.stopped)
            return;
        this.frame = view.requestAnimationFrame(() => {
            this.frame = 0;
            if (!this.body || this.stopped)
                return;
            const rect = this.body.getBoundingClientRect();
            const fraction = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height - view.innerHeight * .6)));
            if (this.progress)
                this.progress.style.transform = `scaleX(${fraction})`;
            let active = '';
            for (const position of this.positions)
                if (position.top <= view.scrollY + 140)
                    active = position.id;
            const past = view.scrollY > 400;
            if (active !== this.activeHeading || past !== this.pastHeader)
                this.zone.run(() => { this.activeHeading = active; this.pastHeader = past; });
        });
    };
    destroy(): void {
        this.stopped = true;
        this.observer?.disconnect();
        this.body?.removeEventListener('error', this.imageError, true);
        const view = this.document.defaultView;
        view?.removeEventListener('scroll', this.onScroll);
        view?.removeEventListener('resize', this.measure);
        view?.cancelAnimationFrame(this.frame);
        this.document.documentElement.style.scrollbarGutter = this.gutter;
    }
}
