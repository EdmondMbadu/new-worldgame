import { AsyncPipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  ViewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { FooterComponent } from '../../components/footer/footer.component';
import { AuthService } from '../../services/auth.service';
import { LanguageService } from '../../services/language.service';
import { NavbarModule } from '../../shared/navbar.module';
import { chapters, questions, transcript } from './guide';

@Component({
  selector: 'app-instructions',
  templateUrl: './instructions.component.html',
  styleUrl: './instructions.component.css',
  imports: [AsyncPipe, RouterLink, NavbarModule, FooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstructionsComponent implements AfterViewInit, OnDestroy {
  readonly user$ = inject(AuthService).user$;
  private readonly language = inject(LanguageService);
  readonly locale = toSignal(this.language.languageChanges$.pipe(map((change) => change.lang)), {
    initialValue: this.language.currentLanguage,
  });
  readonly fragment = toSignal(inject(ActivatedRoute).fragment);
  readonly chapters = chapters;
  readonly questions = questions;
  readonly transcript = transcript;
  readonly current = signal(chapters[0].id);
  readonly position = signal(0);
  readonly videoError = signal(false);
  readonly movie = '/assets/videos/lab-tour.mp4';
  private observer?: IntersectionObserver;
  private playbackLanguage?: string;
  @ViewChild('article') private article!: ElementRef<HTMLElement>;
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('video') private video!: ElementRef<HTMLVideoElement>;

  ngAfterViewInit() {
    const sections = this.article.nativeElement.querySelectorAll<HTMLElement>('[data-section]');
    this.observer = new IntersectionObserver(
      () => {
        const visible = Array.from(sections).filter((section) => section.getBoundingClientRect().top <= 150);
        this.current.set(visible.at(-1)?.dataset['section'] || chapters[0].id);
      },
      { rootMargin: '-148px 0px 0px 0px' },
    );
    sections.forEach((section) => this.observer!.observe(section));
  }

  play(at = 0) {
    const player = this.video.nativeElement;
    const modal = this.dialog.nativeElement;
    if (!modal.open) {
      modal.showModal();
      modal.scrollTop = 0;
    }
    if (this.videoError()) {
      this.videoError.set(false);
      player.load();
    }
    // A native track's default only applies when the browser first selects it.
    // Respect manual subtitle choices until the site language changes.
    const language = this.locale();
    const french = player.textTracks.getTrackById('tour-fr');
    if (french && this.playbackLanguage !== language) {
      const english = player.textTracks.getTrackById('tour-en');
      if (english && language === 'fr') english.mode = 'disabled';
      french.mode = language === 'fr' ? 'showing' : 'disabled';
      this.playbackLanguage = language;
    }
    player.currentTime = at;
    this.position.set(at);
    player.play().catch((error) => {
      if (error.name === 'NotSupportedError') this.videoError.set(true);
    });
  }

  timestamp(seconds: number) {
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    this.video.nativeElement.pause();
  }
}
