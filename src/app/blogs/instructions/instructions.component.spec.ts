import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideRouter, RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { BehaviorSubject, Subject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { LanguageService } from '../../services/language.service';
import { InstructionsComponent } from './instructions.component';

describe('Lab instructions', () => {
  let fixture: ComponentFixture<InstructionsComponent>;
  let page: InstructionsComponent;
  let element: HTMLElement;
  let player: HTMLVideoElement;
  let languageChanges$: Subject<{ lang: string }>;
  let user$: BehaviorSubject<{ email: string } | null>;

  beforeEach(() => {
    user$ = new BehaviorSubject<{ email: string } | null>(null);
    languageChanges$ = new Subject();
    TestBed.configureTestingModule({
      imports: [InstructionsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$ } },
        { provide: LanguageService, useValue: { currentLanguage: 'en', languageChanges$ } },
      ],
    });
    TestBed.overrideComponent(InstructionsComponent, {
      set: { imports: [AsyncPipe, RouterLink], schemas: [NO_ERRORS_SCHEMA] },
    });
    fixture = TestBed.createComponent(InstructionsComponent);
    page = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
    player = element.querySelector('video')!;
    spyOn(player, 'play').and.resolveTo();
    spyOn(player, 'pause');
  });

  it('keeps the public library, private starter and community builder distinct', () => {
    const destinations = Array.from(element.querySelectorAll('main a'), (link) => link.getAttribute('href'));
    for (const path of [
      '/solutions',
      '/start-a-solution',
      '/create-solution',
      '/get-started',
      '/login',
      '/broadcasts',
      '/problem-list-view',
    ]) {
      expect(destinations).toContain(path);
    }
    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(element.querySelector('main')?.classList.contains('guest')).toBeTrue();
    user$.next({ email: 'reader@example.test' });
    fixture.detectChanges();
    expect(element.querySelector('main')?.classList.contains('guest')).toBeFalse();
  });

  it('keeps the old guide links accessible and all chapter targets unique', () => {
    const ids = Array.from(element.querySelectorAll('[id]'), (node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [
      'create-account',
      'workspace',
      'start-solution',
      'd-review',
      'team-chat',
      'add-presentation',
      'video-call',
      'whiteboard',
      'delete-pending-solution',
      'save-solution',
      'submit-solution',
    ])
      expect(ids).toContain(id);
    for (const anchor of Array.from(element.querySelectorAll<HTMLAnchorElement>('main nav a')))
      expect(ids).toContain(anchor.hash.slice(1));
  });

  it('plays the full tour from the main button or cover and seeks from the contents', () => {
    const shortcuts = element.querySelectorAll<HTMLButtonElement>('nav .chapter-play');
    expect(shortcuts.length).toBe(page.chapters.length);
    shortcuts.forEach((button, i) => {
      button.click();
      expect(player.currentTime).toBe(page.chapters[i].time);
    });
    for (const selector of ['.watch-tour', '.poster']) {
      page.play(48);
      element.querySelector<HTMLButtonElement>(selector)!.click();
      expect(player.currentTime).toBe(0);
      expect(element.querySelector('dialog')!.open).toBeTrue();
    }
    languageChanges$.next({ lang: 'fr' });
    fixture.detectChanges();
    expect(element.querySelector('.watch-tour')?.textContent).toContain('Voir la vidéo');
    expect(element.querySelector('.jump')?.textContent).toContain('Voir à partir de');
  });

  it('starts only on request, seeks to each chapter and pauses on close', () => {
    expect(player.preload).toBe('none');
    expect(player.play).not.toHaveBeenCalled();
    const dialog = element.querySelector('dialog')!;
    element.querySelectorAll<HTMLButtonElement>('.jump').forEach((button, i) => {
      button.click();
      expect(dialog.open).toBeTrue();
      expect(player.currentTime).toBe(page.chapters[i].time);
    });
    expect(player.play).toHaveBeenCalledTimes(5);
    dialog.close();
    dialog.dispatchEvent(new Event('close'));
    expect(player.pause).toHaveBeenCalled();
  });

  it('keeps English and French captions aligned with the 90-second tour', () => {
    expect(Array.from(player.querySelectorAll('track'), (track) => track.srclang)).toEqual(['fr', 'en']);
    const cues = element.querySelectorAll<HTMLButtonElement>('.transcript button');
    expect(cues.length).toBe(page.transcript.length);
    page.transcript.forEach((cue, i) => {
      expect(cue.at).toBeGreaterThan(page.transcript[i - 1]?.at ?? -1);
      expect(cue.at).toBeLessThan(90);
      expect(cues[i].textContent).toContain(cue.text[0]);
      cues[i].click();
      expect(player.currentTime).toBe(cue.at);
    });
    player.textTracks[1].mode = 'showing';
    languageChanges$.next({ lang: 'fr' });
    fixture.detectChanges();
    expect(element.querySelector('h1')?.textContent).toContain('Comment utiliser');
    expect(element.querySelector('.transcript')?.textContent).toContain('copiez le lien');
    expect(element.querySelector('track')!.default).toBeTrue();
    page.play();
    expect(player.textTracks[0].mode).toBe('showing');
    expect(player.textTracks[1].mode).toBe('disabled');
    player.textTracks[0].mode = 'disabled';
    page.play(30);
    expect(player.textTracks[0].mode).toBe('disabled');
  });
});
