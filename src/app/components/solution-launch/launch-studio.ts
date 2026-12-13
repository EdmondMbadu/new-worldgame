import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, timeout } from 'rxjs';
import { Solution } from '../../models/solution';
import { formatStudioReport } from '../playground-steps/studio-report';
import { LaunchIcon } from './launch-art';
import { HistoryCursor, LaunchStudioService, Material, newFormats, launchSource } from './launch-studio.service';
import { Letter, Lane, webUrl } from './launch';

@Component({
  selector: 'launch-studio', standalone: true, imports: [CommonModule, FormsModule, LaunchIcon],
  templateUrl: './launch-studio.html', styleUrl: './launch-studio.css',
})
export class LaunchStudio implements OnChanges, OnDestroy {
  @ViewChild('library') library!: ElementRef<HTMLDialogElement>;
  @Input() solution?: Solution;
  @Input() uid = '';
  @Input() id = '';
  @Input() article?: Letter;
  @Input() lane: Lane = 'publish';
  @Output() insert = new EventEmitter<string>();
  view: 'shelf' | 'history' | 'create' | 'reader' = 'shelf';
  recent: Material[] = [];
  older: Material[] = [];
  private sub?: Subscription;
  private cursor?: HistoryCursor;
  private scope = 0;
  private overdue?: ReturnType<typeof setTimeout>;
  hasMore = false;
  loading = false;
  loadingHistory = false;
  readError = false;
  inserting = false;
  selected?: Material;
  preview = '';
  directions = '';
  type = 'executive-summary';
  writing = false;
  linking = false;
  preparing = false;
  file?: File;
  error = '';
  message = '';
  emailLink = '';
  longEmail = false;
  private fromHistory = false;
  readonly formats = newFormats;
  readonly webUrl = webUrl;

  constructor(private studio: LaunchStudioService) {}
  get ready() { return this.recent.filter(item => item.state === 'ready'); }
  get pending() { return this.recent.filter(item => item.state === 'pending'); }
  get usableSource() { return this.solution && !!launchSource(this.solution); }
  get alreadyWriting() { return this.pending.some(item => item.type === this.type); }
  get currentFormat() { return newFormats.find(f => this.type === f.id)!; }
  get canShareFile() { return !!this.file && !!navigator.canShare?.({files:[this.file]}); }
  get count() { return this.ready.length + (this.article?.body.trim() ? 1 : 0); }
  get subtitle() {
    if (this.loading) return 'Loading your work…';
    if (this.writing || this.pending.length) return 'Preparing your report…';
    if (this.count) return this.count + ' ready to use';
    return 'Articles, reports & summaries';
  }
  get sourceDocuments() {
    return (this.solution?.documents || []).filter(file => webUrl(file.downloadURL));
  }
  ngOnChanges(changes: SimpleChanges) {
    if (!changes['uid'] && !changes['id'] && !changes['solution']) return;
    if (!changes['uid'] && !changes['id'] && changes['solution']?.previousValue && this.solution) return;
    this.scope++;
    this.close();
    this.resetSubscription();
    this.loading = this.loadingHistory = this.writing = this.readError = this.linking = false;
    this.recent = [];
    this.older = [];
    this.directions = '';
    if (this.uid && this.id && this.solution) this.reload();
  }
  private resetSubscription() {
    this.sub?.unsubscribe();
    clearTimeout(this.overdue);
  }
  ngOnDestroy() { this.scope++; this.resetSubscription(); }
  reload() {
    this.resetSubscription();
    this.loading = true;
    this.readError = false;
    this.sub = this.studio.recent(this.uid, this.id).pipe(timeout({first:20000})).subscribe({
      next: items => {
        this.recent = items;
        this.loading = false;
        clearTimeout(this.overdue);
        if (this.pending.length) this.overdue = setTimeout(() => this.reload(), 610000);
      },
      error: () => {this.loading = false; this.readError = true;},
    });
  }
  open(inserting = false) {
    this.inserting = inserting;
    this.fromHistory = false;
    this.library.nativeElement.showModal();
    this.go('shelf');
  }
  close() {
    this.library?.nativeElement.close();
    this.selected = this.file = undefined;
    this.preview = '';
    this.preparing = false;
  }
  go(view: LaunchStudio['view']) {
    this.view = view;
    this.error = this.message = '';
    if (view !== 'reader') {
      this.selected = this.file = undefined;
      this.preparing = false;
      this.preview = '';
    }
    this.library.nativeElement.scrollTop = 0;
    this.library.nativeElement.focus();
  }
  create() {
    this.type = this.lane === 'fund' ? 'funding-sources' : this.lane === 'publish' ? 'article-500' : 'executive-summary';
    this.go('create');
  }
  async generate() {
    if (this.writing || !this.solution || !this.uid || !this.id || !this.usableSource ||
      this.pending.some(item => item.type === this.type)) return;
    this.writing = true;
    const scope = this.scope;
    const report = this.studio.generate(this.uid, this.id, this.solution, this.type, this.directions);
    this.go('shelf');
    try {
      await report;
      if (scope !== this.scope) return;
      this.directions = '';
      if (this.readError) this.reload();
    } catch {
      if (scope === this.scope) this.error = 'Studio couldn’t start this report. Check your connection and try again.';
    } finally { if (scope === this.scope) this.writing = false; }
  }
  async history(more = false) {
    if (this.loadingHistory) return;
    const scope = this.scope;
    this.go('history');
    if (!more) { this.older = []; this.cursor = undefined; this.hasMore = false; }
    this.loadingHistory = true;
    try {
      const page = await this.studio.history(this.uid, this.id, this.cursor);
      if (scope !== this.scope) return;
      this.older = [...this.older, ...page.items];
      this.cursor = page.cursor;
      this.hasMore = !!page.cursor;
    } catch {
      if (scope === this.scope) this.error = 'Couldn’t retrieve older reports. Please try again.';
    } finally { if (scope === this.scope) this.loadingHistory = false; }
  }
  readArticle() {
    if (!this.article) return;
    this.read({ id:'article', type:'article', label:'Article draft', heading:this.article.subject, local:true,
      text:this.article.body, byline:'', fr:false, time:0, state:'ready' });
  }
  read(item: Material) {
    this.fromHistory = this.view === 'history';
    this.selected = item;
    this.preview = formatStudioReport(item.text, item.type).html;
    const subject = [item.heading, item.label].filter(Boolean).join(' — ').replace(/[\r\n]/g, ' ').slice(0,220);
    const envelope = 'mailto:?subject=' + encodeURIComponent(subject);
    const message = envelope + '&body=' + encodeURIComponent(item.text);
    this.longEmail = message.length >= 1900;
    this.emailLink = this.longEmail ? envelope : message;
    this.go('reader');
  }
  async link() {
    const item = this.selected;
    if (!item?.unassigned || this.linking) return;
    const scope = this.scope;
    this.linking = true;
    try {
      await this.studio.link(this.uid, this.id, this.solution?.title || '', item);
      if (scope !== this.scope) return;
      item.unassigned = false;
      item.heading = this.solution?.title || '';
      if (item === this.selected) this.message = 'Linked to this solution.';
    } catch {
      if (item === this.selected) this.error = 'Couldn’t link this report. Check the report and try again.';
    } finally { if (scope === this.scope) this.linking = false; }
  }
  back() { this.go(this.view === 'reader' && this.fromHistory ? 'history' : 'shelf'); }
  use(item: Material) {
    this.close();
    this.insert.emit(item.text);
  }
  async copy(item: Material, email = false) {
    this.message = this.error = '';
    try {
      await navigator.clipboard.writeText(item.text);
      if (item !== this.selected) return;
      this.message = email ? 'Text copied. Paste it into your email draft.' : 'Text copied.';
      if (email) window.location.href = this.emailLink;
    } catch {
      if (item === this.selected) this.error = 'Select the report text to copy it manually.';
    }
  }
  async pdf(item: Material) {
    if (this.preparing) return;
    this.error = this.message = '';
    this.preparing = true;
    try {
      if (!this.file) {
        const {createStudioPdf} = await import('../playground-steps/studio-pdf');
        if (this.selected !== item) return;
        const title = item.heading || item.label;
        const {blob} = await createStudioPdf({
          title, label:item.label, html:this.preview, byline:item.byline, fr:item.fr, concise:item.type === 'executive-summary',
          date: item.time ? new Date(item.time).toLocaleDateString(item.fr ? 'fr-FR' : 'en-US', {dateStyle:'long'}) : '',
        });
        if (this.selected !== item) return;
        const name = [item.heading,item.label].filter(Boolean).join(' - ').replace(/[^\p{L}\p{N} ._-]+/gu,'').slice(0,140);
        this.file = new File([blob], name + '.pdf', {type:'application/pdf'});
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(this.file);
      a.download = this.file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      this.message = 'PDF ready. Attach the downloaded file in your email app.';
    } catch {
      if (this.selected === item) this.error = 'Couldn’t prepare the PDF. Try again or copy the text.';
    } finally { if (this.selected === item) this.preparing = false; }
  }
  async shareFile() {
    if (!this.file || !this.canShareFile) return;
    try { await navigator.share({files:[this.file]}); }
    catch (error) {
      if ((error as Error)?.name !== 'AbortError') this.error = 'Use the downloaded file to share this PDF.';
    }
  }
}
