import { Component, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subject, takeUntil } from 'rxjs';
import { LanguageService } from 'src/app/services/language.service';
import { SeoService } from 'src/app/services/seo.service';
import { GSL_2027_STARTS_AT } from 'src/app/utils/gsl-workshop-dates';
import { GLOBAL_LAB_CONTENT, GSL_FILM, GSL_LINKS, GSL_PHOTOS, GlobalLabContent } from './global-lab.content';

@Component({
  selector: 'app-global-lab',
  templateUrl: './global-lab.component.html',
  styleUrl: './global-lab.component.css',
  standalone: false,
})
export class GlobalLabComponent implements OnInit, OnDestroy {
  readonly film = GSL_FILM;
  readonly photos = GSL_PHOTOS;
  readonly links = GSL_LINKS;
  currentLanguage: 'en' | 'fr' = 'en';
  /** Which video is playing: 'film', a gallery video id, or none. Videos load only when played. */
  playing: string | null = null;
  daysToGo = 0;
  private readonly embeds = new Map<string, SafeResourceUrl>();
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly sanitizer: DomSanitizer,
    private readonly languageService: LanguageService,
    private readonly seo: SeoService,
  ) {}

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    this.daysToGo = Math.ceil((new Date(GSL_2027_STARTS_AT).getTime() - Date.now()) / 86_400_000);
    this.setLanguage(this.languageService.currentLanguage);
    this.languageService.languageChanges$
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ lang }) => this.setLanguage(lang));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get copy(): GlobalLabContent {
    return GLOBAL_LAB_CONTENT[this.currentLanguage];
  }

  /** "Starts in 199 days", or nothing once the Lab is over. */
  get countdown(): string {
    if (this.daysToGo > 0) return this.copy.hero.startsIn(this.daysToGo);
    if (this.daysToGo > -10) return this.copy.hero.underway;
    return '';
  }

  play(id: string): void {
    this.playing = id;
  }

  watchFilm(): void {
    document.getElementById('film')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.playing = 'film';
  }

  embed(src: string): SafeResourceUrl {
    let url = this.embeds.get(src);
    if (!url) {
      url = this.sanitizer.bypassSecurityTrustResourceUrl(src);
      this.embeds.set(src, url);
    }
    return url;
  }

  private setLanguage(language: string): void {
    this.currentLanguage = language === 'fr' ? 'fr' : 'en';
    this.seo.updateMetaTags({
      title: this.copy.meta.title,
      description: this.copy.meta.description,
      url: 'https://newworld-game.org/global-lab',
      image: this.photos.un,
      type: 'website',
    });
  }
}
