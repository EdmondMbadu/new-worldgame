import {
  AfterViewInit,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  NgZone,
  signal,
  viewChild,
  ViewChild,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AuthService } from 'src/app/services/auth.service';
import { AvatarRegistryService } from 'src/app/services/avatar-registry.service';
import { AIOption, DataService } from 'src/app/services/data.service';
import { LanguageService } from 'src/app/services/language.service';

interface Atlas {
  replay(): void;
  finish(): void;
  destroy(): void;
}

interface MapPin {
  country: string;
  need: string;
  x: number;
  y: number;
}

interface FeaturedGoal {
  number: number;
  color: string;
  url: string;
  image: string;
}

@Component({
  selector: 'app-landing-page',
  templateUrl: './landing-page.component.html',
  styleUrls: [
    './landing-page.component.css',
    './landing-sections.css',
    './landing-goals.css',
    './landing-map.css',
  ],
  standalone: false,
})
export class LandingPageComponent implements AfterViewInit {
  private readonly router = inject(Router);
  private readonly avatars = inject(AvatarRegistryService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  readonly language = inject(LanguageService);
  readonly assistants = inject(DataService).aiOptions;
  readonly featured = this.assistants.slice(0, 4);
  readonly portraits: Record<string, string> = {
    zara: '/assets/img/zara-agent-thumb.png',
    arjun: '/assets/img/arjun-agent-thumb.png',
    sofia: '/assets/img/sofia-agent-thumb.png',
    tane: '/assets/img/tane-agent-thumb.png',
  };
  readonly paths = [
    { key: 'individual', image: 'individual', route: '/get-started' },
    { key: 'schools', image: 'classroom', route: '/landing-college' },
    { key: 'partners', image: 'community', route: '/contact' },
  ];
  readonly goals = toSignal(
    inject(HttpClient)
      .get<FeaturedGoal[]>('/solutions/goals.json')
      .pipe(catchError(() => of([]))),
  );
  readonly goalNumbers = Array.from({ length: 17 }, (_, i) => i + 1);
  readonly activeGoal = signal(7);
  goalPosition = this.activeGoal();
  readonly goalDuration = 12000;
  readonly goalTour = signal(false);
  readonly goalLinksHovered = signal(false);
  private readonly goalBar = viewChild<ElementRef<HTMLElement>>('goalBar');
  private readonly goalBarVisible = signal(false);
  readonly goalPlaying = computed(
    () =>
      this.goalTour() &&
      this.goalBarVisible() &&
      this.pageVisible() &&
      !this.film() &&
      !this.goalLinksHovered(),
  );
  readonly goalsInView = signal(false);
  readonly groups = signal<MapPin[][]>([]);
  readonly groupIndex = signal(0);
  readonly rotating = signal(false);
  readonly pinHovered = signal(false);
  readonly pinFocused = signal(false);
  private readonly mapInView = signal(false);
  private readonly pageVisible = signal(true);
  readonly filmUrl = 'https://www.youtube.com/watch?v=vLIhfgoP7-s';
  showAllAssistants = false;
  readonly film = signal<'youtube' | 'local' | null>(null);
  readonly unfolded = signal(false);
  readonly mapFailed = signal(false);
  readonly mapReady = signal(false);
  private atlas?: Atlas;

  @ViewChild('map') private canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('impact') private impact!: ElementRef<HTMLElement>;
  @ViewChild('player') private player!: ElementRef<HTMLDialogElement>;

  constructor() {
    // Only count reading time while the visitor can see the story controls.
    effect((cleanup) => {
      const bar = this.goalBar()?.nativeElement;
      if (!bar) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          this.goalBarVisible.set(entry.intersectionRatio >= 0.5);
        },
        { rootMargin: '-78px 0px 0px', threshold: 0.5 },
      );
      observer.observe(bar);
      cleanup(() => observer.disconnect());
    });

    effect((cleanup) => {
      const collection = this.goals();
      if (!collection?.length || !this.goalPlaying()) return;
      const next = collection[this.activeGoal() % collection.length];
      // Warm only the upcoming thumbnail, never the entire library.
      const thumbnail = new Image();
      thumbnail.fetchPriority = 'low';
      thumbnail.src = next.image;
      const timer = window.setTimeout(() => this.showGoal(next.number), this.goalDuration);
      cleanup(() => window.clearTimeout(timer));
    });

    effect((cleanup) => {
      const count = this.groups().length;
      if (
        count < 2 ||
        !this.rotating() ||
        !this.unfolded() ||
        !this.mapInView() ||
        !this.pageVisible() ||
        this.film() ||
        this.pinHovered() ||
        this.pinFocused()
      )
        return;
      const next = (this.groupIndex() + 1) % count;
      const timer = window.setTimeout(() => this.groupIndex.set(next), 7000);
      cleanup(() => window.clearTimeout(timer));
    });
  }

  ngAfterViewInit(): void {
    // Load only on the public page. Animation frames never trigger app-wide checks.
    this.zone.runOutsideAngular(async () => {
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const updateMotion = () => {
        this.rotating.set(!motion.matches);
        this.goalTour.set(!motion.matches);
      };
      const updateVisibility = () => this.pageVisible.set(!document.hidden);
      updateMotion();
      updateVisibility();
      motion.addEventListener('change', updateMotion);
      document.addEventListener('visibilitychange', updateVisibility);
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === this.canvas.nativeElement) this.mapInView.set(entry.isIntersecting);
          else if (entry.isIntersecting) {
            this.goalsInView.set(true);
            observer.unobserve(entry.target);
          }
        }
      });
      observer.observe(this.canvas.nativeElement);
      observer.observe(this.impact.nativeElement);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        motion.removeEventListener('change', updateMotion);
        document.removeEventListener('visibilitychange', updateVisibility);
      });
      try {
        const url = '/unmet/landing-atlas.js';
        const module = await import(/* @vite-ignore */ url);
        if (this.destroyRef.destroyed) return;
        this.atlas = module.mount(this.canvas.nativeElement, (flat: boolean) => this.unfolded.set(flat));
        this.groups.set(module.groups ?? []);
        this.mapReady.set(true);
      } catch {
        this.mapFailed.set(true);
      }
    });
    this.destroyRef.onDestroy(() => this.atlas?.destroy());
  }

  chooseGroup(index: number): void {
    this.rotating.set(false);
    this.groupIndex.set(index);
  }

  chooseGoal(number: number): void {
    this.goalTour.set(false);
    this.showGoal(number);
  }

  private showGoal(number: number): void {
    // Keep the highlight on the shortest arc, including between 17 and 1.
    const count = this.goalNumbers.length;
    const delta = number - this.activeGoal();
    this.goalPosition += delta - Math.round(delta / count) * count;
    this.activeGoal.set(number);
  }

  revealImage(image: HTMLImageElement): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    image.getAnimations().forEach((animation) => animation.cancel());
    image.animate(
      [
        { opacity: 0.65, transform: 'scale(1.06)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 520, easing: 'ease-out' },
    );
  }

  toggleMap(): void {
    this.pinHovered.set(false);
    this.pinFocused.set(false);
    this.zone.runOutsideAngular(() => (this.unfolded() ? this.atlas?.replay() : this.atlas?.finish()));
  }

  playIntroVideo(): void {
    this.film.set('youtube');
    this.player.nativeElement.showModal();
  }

  private slugify(name: string) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
  openAvatar(ai: AIOption) {
    const slug = this.slugify(ai.name);
    const destination = `/avatar/${slug}`;

    if (!this.auth.currentUser?.uid) {
      this.auth.setRedirectUrl(destination);
      sessionStorage.setItem('redirectTo', destination);
    }

    const avatarState = this.avatars.getBySlug(slug) ?? ai;
    this.router.navigate(['/avatar', slug], { state: { avatar: avatarState } });
  }
}
