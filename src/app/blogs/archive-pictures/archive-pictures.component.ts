import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { TranslateService } from '@ngx-translate/core';
import { archivePhoto, Group, groups, Photo } from './photo-catalog';

@Component({
  selector: 'app-archive-pictures',
  templateUrl: './archive-pictures.component.html',
  styleUrls: ['./archive-pictures.component.css', './viewer.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class ArchivePicturesComponent implements OnDestroy {
  private readonly storage = inject(AngularFireStorage);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslateService);
  readonly photos = signal<Photo[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly group = signal<Group>('all');
  readonly categories = computed(() =>
    groups.filter((g) => g === 'all' || this.photos().some((p) => p.info?.group === g)),
  );
  readonly visible = computed(() =>
    this.group() === 'all' ? this.photos() : this.photos().filter((p) => p.info?.group === this.group()),
  );
  readonly prints = computed(() => this.photos().slice(1, 4));
  readonly index = signal(0);
  readonly playing = signal(false);
  readonly current = computed(() => this.sequence()[this.index()]);
  readonly sequence = signal<Photo[]>([]);
  readonly broken = signal(new Set<string>());
  private timer?: ReturnType<typeof setInterval>;
  private startX = 0;

  constructor() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.failed.set(false);
    this.storage
      .ref('archive-pictures-gsl')
      .listAll()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          const photos = result.items
            .filter((ref) => /\.(jpe?g|png|webp|gif|avif)$/i.test(ref.name))
            .map(archivePhoto)
            .sort(
              (a, b) => (a.info?.order ?? Infinity) - (b.info?.order ?? Infinity) || a.id.localeCompare(b.id),
            );
          this.photos.set(photos);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  caption(photo: Photo) {
    return photo.info
      ? photo.info[this.i18n.currentLang === 'fr' ? 'fr' : 'en']
      : this.i18n.instant('archivePictures.galleryAlt');
  }

  open(dialog: HTMLDialogElement, photos: Photo[], index = 0, play = false) {
    this.sequence.set(photos);
    this.index.set(index);
    dialog.showModal();
    if (play) this.toggle();
  }

  move(by: number) {
    const count = this.sequence().length;
    this.index.update((i) => (i + by + count) % count);
  }

  toggle() {
    if (this.playing()) return this.stop();
    this.playing.set(true);
    this.timer = setInterval(() => this.move(1), 5000);
  }

  stop() {
    clearInterval(this.timer);
    this.playing.set(false);
  }

  swipeStart(event: TouchEvent) {
    this.startX = event.touches[0].clientX;
  }
  swipeEnd(event: TouchEvent) {
    const offset = event.changedTouches[0].clientX - this.startX;
    if (Math.abs(offset) > 50) this.move(offset > 0 ? -1 : 1);
  }

  markBroken(photo: Photo) {
    this.broken.update((urls) => new Set(urls).add(photo.url));
  }
  retry(photo: Photo) {
    this.broken.update((urls) => {
      const next = new Set(urls);
      next.delete(photo.url);
      return next;
    });
  }
  ngOnDestroy() {
    this.stop();
  }
}
