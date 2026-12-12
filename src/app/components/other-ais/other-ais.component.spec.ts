import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { OtherAisComponent } from './other-ais.component';

describe('AI guide directory', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [OtherAisComponent],
      imports: [CommonModule, RouterModule, TranslateModule.forRoot()],
      providers: [provideRouter([]), { provide: AuthService, useValue: { user$: of(null) } }],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('en', { otherAis: { avatars: { albert: { focus: 'Physics' } } } });
    i18n.use('en');
  });

  it('links a guide found by specialty to their profile', () => {
    const fixture = TestBed.createComponent(OtherAisComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input');
    input.value = 'physics';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const cards = fixture.nativeElement.querySelectorAll('article');
    expect(cards.length).toBe(1);
    expect(cards[0].querySelector('a').getAttribute('href')).toBe('/avatar/albert-einstein');
  });

  it('matches exact goals and combines filters, counts and reset', () => {
    const page = TestBed.createComponent(OtherAisComponent).componentInstance;
    const all = page.guides().length;
    page.search.set('SDG 1');
    expect(page.visible().some((a) => a.name === 'Albert Einstein')).toBeFalse();
    page.search.set('SDG 11');
    page.goal.set(7);
    page.group.set('elder');
    expect(page.visible().map((a) => a.name)).toEqual(['Albert Einstein']);
    expect(page.counts().elder).toBe(1);
    page.clear();
    expect(page.visible().length).toBe(all);
  });
});
