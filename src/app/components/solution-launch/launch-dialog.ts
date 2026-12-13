import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { User } from '../../models/user';
import { SlpLocationContext } from '../../services/slp-launch-resource.service';
import { SlpLocationPickerComponent } from '../slp-location-picker/slp-location-picker.component';
import { LaunchIcon } from './launch-art';
import { LaunchNotebook } from './launch-notebook';
import { deadlinePassed, download, emailAddress, Entry, freshEntry, Lane, lanes, Lead, Letter, sections, stages, startLetter, webUrl } from './launch';

type Panel = 'place' | 'lead' | 'new' | 'write' | 'remove';
@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, LaunchIcon, RouterLink, SlpLocationPickerComponent],
  selector: 'launch-dialog',
  templateUrl: './launch-dialog.html',
  styleUrl: './launch-dialog.css',
})
export class LaunchDialog {
  @Input({required: true}) book!: LaunchNotebook;
  @Input({required: true}) lane!: Lane;
  @Input() user: User | null = null;
  @Input() id = '';
  @Input() title = '';
  @Input() description = '';
  @Input() link = '';
  @Input() location: SlpLocationContext = {mode: 'global'};
  @Output() place = new EventEmitter<SlpLocationContext>();
  @Output() hideLead = new EventEmitter<Lead>();
  @Output() notify = new EventEmitter<string>();
  @Output() materials = new EventEmitter<void>();
  @ViewChild('editor') editor?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('modal') modal!: ElementRef<HTMLDialogElement>;
  readonly stages = stages;
  readonly sections = sections;
  readonly lanes = lanes;
  readonly webUrl = webUrl;
  readonly emailAddress = emailAddress;
  panel?: Panel;
  item?: Entry;
  letter: Letter = {subject: '', body: ''};
  warning = '';
  feedback = '';
  inserted = false;
  editorTouched = false;
  discard = false;
  private original = '';
  private previous?: Panel;
  get enabled() { return !!(this.id && this.user?.uid); }
  get existing() {
    const item = this.item;
    return !!item && !!this.book.find(item.lead);
  }
  get message() { return [this.letter.subject, this.letter.body].join('\n\n'); }
  get mailto() {
    return this.envelope + '&body=' + encodeURIComponent(this.letter.body);
  }
  get envelope() {
    return 'mailto:' + encodeURIComponent(emailAddress(this.letter.to)).replace('%40','@') +
      '?subject=' + encodeURIComponent(this.letter.subject);
  }
  insert(text: string) {
    if (this.panel !== 'write' || !text.trim()) return;
    const current = this.letter.body;
    const editor = this.editor?.nativeElement;
    const cursor = this.editorTouched && editor?.value === current ? editor.selectionEnd : current.length;
    const closing = current.lastIndexOf('\n\nThank you,');
    const position = this.item && closing > 0 && cursor === current.length ? closing : cursor;
    const before = current.slice(0, position).trimEnd();
    const after = current.slice(position).trimStart();
    const inserted = [before, text.trim()].filter(Boolean).join('\n\n');
    const body = [inserted, after].filter(Boolean).join('\n\n');
    if (body.length > 120000) {
      this.warning = 'This report is too long to insert. Download it as a PDF from Studio instead.';
      return;
    }
    this.letter.body = body;
    this.inserted = true;
    this.warning = this.feedback = '';
    if (editor) {
      editor.value = body;
      editor.focus();
      editor.setSelectionRange(inserted.length - text.trim().length, inserted.length, 'backward');
    }
  }
  async emailLongDraft() {
    const {body} = this.letter;
    const envelope = this.envelope;
    try {
      await navigator.clipboard.writeText(body);
      if (this.panel !== 'write' || body !== this.letter.body) return;
      this.feedback = 'Copied';
      window.location.href = envelope;
    } catch {
      this.warning = 'Copy the message manually, then paste it into your email app.';
    }
  }
  get hasPrompts() { return /\[(?:Describe the problem|Your name|Walk readers|Describe what|Name the people)/.test(this.message); }
  get deadlinePassed() { return deadlinePassed(this.item?.lead.deadline); }
  private snapshot() { return JSON.stringify([this.item, this.letter]); }
  private open(panel: Panel) {
    this.warning = this.feedback = '';
    this.discard = false;
    this.panel = panel;
    const dialog = this.modal.nativeElement;
    if (!dialog.open) {
      this.original = this.snapshot();
      dialog.showModal();
    }
    dialog.scrollTop = 0;
    dialog.focus();
  }
  reset() {
    this.modal?.nativeElement.close();
    this.panel = this.previous = undefined;
    this.item = undefined;
    this.inserted = false;
    this.editorTouched = false;
    this.letter = {subject:'',body:''};
    this.discard = false;
  }
  close() {
    if (this.discard) { this.discard = false; return; }
    if (this.original !== this.snapshot()) { this.discard = true; return; }
    this.reset();
  }
  selectPlace() { this.open('place'); }
  apply(location: SlpLocationContext) {
    this.reset();
    this.place.emit(location);
  }
  inspect(lead: Lead) {
    const saved = this.book.find(lead);
    this.item = saved ? {...saved, lead: {...lead}} : freshEntry({...lead});
    this.open('lead');
  }
  add() {
    this.item = freshEntry({id: crypto.randomUUID(), lane: this.lane, source: 'manual', name: '', kind:'', why:''});
    this.open('new');
  }
  confirmRemove(entry: Entry) {
    this.previous = this.panel;
    this.item = entry;
    this.open('remove');
  }
  cancelRemove() { this.previous ? this.open(this.previous) : this.reset(); }
  remove() {
    if (this.item && this.book.remove(this.item)) {
      this.reset();
      this.notify.emit('Removed from Saved');
    }
  }
  compose() {
    const clean = !this.panel || this.original === this.snapshot();
    const saved = this.item ? this.item.draft : this.book.data.article;
    this.letter = saved ? {...saved} : startLetter(this.title, this.description, this.user, this.item?.lead);
    this.open('write');
    if (clean) this.original = this.snapshot();
  }
  save() {
    this.warning = '';
    if (this.item && this.panel === 'new') {
      const lead = this.item.lead;
      const url = lead.url?.trim() || '';
      const address = url && !url.includes(':') ? 'https://' + url : url;
      if (!lead.name.trim()) { this.warning = 'Enter a name.'; return; }
      if (address && !webUrl(address)) { this.warning = 'Enter a valid website address.'; return; }
      if (lead.email && !emailAddress(lead.email)) { this.warning = 'Check the email address.'; return; }
      lead.name = lead.name.trim();
      lead.url = webUrl(address);
      lead.email = emailAddress(lead.email);
      lead.kind = sections[lead.lane].singular;
      if (this.existing) { this.warning = 'This contact is already in your saved list.'; return; }
    }
    if (this.panel === 'write' && this.item) {
      if (this.letter.to && !emailAddress(this.letter.to)) { this.warning = 'Check the recipient email.'; return; }
      this.item.draft = {...this.letter};
    }
    const ok = this.item ? this.book.save(this.item) : this.book.saveArticle(this.letter);
    if (ok) {
      this.notify.emit(this.panel === 'write' ? 'Draft saved on this device' : 'Saved on this device');
      this.reset();
    }
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(this.message);
      this.feedback = 'Copied';
    } catch { this.warning = 'Clipboard access is off. Select the draft and copy it manually.'; }
  }
  downloadText() { download(this.item ? 'outreach.txt' : 'article.txt', this.message); }
}
