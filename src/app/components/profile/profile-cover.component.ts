import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, inject } from '@angular/core';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';

export const defaultLandscape = '/assets/img/community/valley-800.webp';

@Component({
  selector: 'app-profile-cover',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @let p = 'profile.page' | translate;
    <dialog #dialog class="lab-dialog" aria-labelledby="cover-title" (close)="closed.emit()" (cancel)="saving && $event.preventDefault()">
      <h2 id="cover-title">{{ p.cover }}</h2>
      <p>{{ p.coverHint }}</p>
      <img [src]="preview || (reset ? landscape : current || landscape)" alt="" (load)="imageLoaded($event)" (error)="imageFailed($event)">
      <input type="file" hidden #picker accept="image/jpeg,image/png,image/webp" (change)="choose(picker.files?.item(0)); picker.value = ''">
      <div class="choices">
        <button type="button" class="lab-action" [disabled]="saving" (click)="picker.click()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/></svg>
          {{ p.choose }}
        </button>
        @if (current || preview) {
          <button type="button" [disabled]="saving" (click)="restore()">{{ p.restore }}</button>
        }
      </div>
      @if (error) { <p class="error" role="alert">{{ error | translate }}</p> }
      <footer>
        <button type="button" class="lab-action" [disabled]="saving" (click)="dialog.close()">{{ p.cancel }}</button>
        <button type="button" class="lab-action primary" [disabled]="saving || !canSave" (click)="save()">
          {{ saving ? p.saving : p.save }}
        </button>
      </footer>
    </dialog>
  `,
  styles: `
    dialog { width: min(92%, 540px); max-height: 92dvh; padding: clamp(18px,4vw,28px); margin: auto; border: 0; border-radius: 22px; background: var(--lab-panel); color: var(--lab-ink); }
    dialog::backdrop { background: #0b201f80; }
    h2 { font: 400 32px/1.15 var(--lab-serif); }
    p { color: var(--lab-muted); font-size: 14px; line-height: 1.5; margin-top: 8px; }
    img { display: block; width: 100%; aspect-ratio: 3.2; object-fit: cover; object-position: center 56%; border-radius: 12px; margin: 20px 0 14px; }
    .choices, footer { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .choices { justify-content: space-between; color: var(--lab-teal); font-size: 14px; }
    .choices button:hover { text-decoration: underline; }
    footer { border-top: 1px solid var(--lab-line); margin-top: 24px; padding-top: 18px; justify-content: flex-end; }
    button:disabled { opacity: .55; cursor: default; }
    .error { color: var(--lab-danger); }
  `,
})
export class ProfileCoverComponent implements AfterViewInit, OnDestroy {
  @Input({required: true}) uid!: string;
  @Input() current = '';
  @Output() saved = new EventEmitter<string>();
  @Output() closed = new EventEmitter<void>();
  @ViewChild('dialog') dialog!: ElementRef<HTMLDialogElement>;
  private readonly storage = inject(AngularFireStorage);
  private readonly data = inject(DataService);
  private readonly auth = inject(AuthService);
  readonly landscape = defaultLandscape;
  file?: File;
  preview = '';
  private decoded = false;
  reset = false;
  saving = false;
  error = '';

  ngAfterViewInit() {
    this.dialog.nativeElement.showModal();
  }

  choose(file?: File | null) {
    if (!file || this.saving) return;
    this.clearPreview();
    this.reset = false;
    this.error = '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.error = 'profile.page.coverType';
    } else if (file.size >= 5000000) {
      this.error = 'profile.upload.errors.fileTooLarge';
    } else {
      this.file = file;
      this.preview = URL.createObjectURL(file);
    }
  }

  get canSave(): boolean {
    return this.file ? this.decoded : this.reset && !!this.current;
  }

  imageLoaded(event: Event) {
    this.decoded = !!this.preview && (event.target as HTMLImageElement).currentSrc === this.preview;
  }

  imageFailed(event: Event) {
    if (this.preview) {
      this.clearPreview();
      this.error = 'profile.page.coverType';
    } else {
      const img = event.target as HTMLImageElement;
      if (img.getAttribute('src') !== this.landscape) img.src = this.landscape;
    }
  }

  restore() {
    this.clearPreview();
    this.error = '';
    this.reset = true;
  }

  async save() {
    if (this.saving || this.auth.currentUser?.uid !== this.uid || !this.canSave) return;
    this.saving = true;
    this.error = '';
    try {
      let url = '';
      if (this.file) {
        const extension = this.file.type.split('/')[1];
        const path = 'profile-covers/' + this.uid + '/' + crypto.randomUUID() + '.' + extension;
        const upload = await this.storage.upload(path, this.file);
        url = await upload.ref.getDownloadURL();
      }
      if (this.auth.currentUser?.uid !== this.uid) return;
      await this.data.updateProfileCover(this.uid, url);
      this.saved.emit(url);
      this.dialog.nativeElement.close();
    } catch {
      this.error = 'profile.page.saveError';
    } finally {
      this.saving = false;
    }
  }

  private clearPreview() {
    if (this.preview) URL.revokeObjectURL(this.preview);
    this.preview = '';
    this.decoded = false;
    this.file = undefined;
  }

  ngOnDestroy() {
    this.clearPreview();
  }
}
