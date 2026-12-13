import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { OurTeamComponent } from './our-team.component';

describe('OurTeamComponent', () => {
  function render(unavailable = false) {
    const valueChanges = () =>
      unavailable
        ? throwError(() => new Error('offline'))
        : of([{ id: 'zara-nkosi', title: 'Meet Zara', url: 'intro.mp4' }]);
    TestBed.configureTestingModule({
      declarations: [OurTeamComponent],
      imports: [CommonModule, RouterModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of(null) } },
        { provide: AngularFirestore, useValue: { collection: () => ({ valueChanges }) } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(OurTeamComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('cycles through biographies and keeps the external profile with the right person', () => {
    const fixture = render();
    const page = fixture.nativeElement;
    page.querySelector('.people button').click();
    expect(page.querySelector('dialog').open).toBeTrue();
    expect(page.querySelector('.bio a').href).toContain('medard-gabel');
    page.querySelector('.bio footer button').click();
    fixture.detectChanges();
    expect(page.querySelector('#person-name').textContent).toBe('Baruch Bashan');
    expect(page.querySelector('.bio a')).toBeNull();
    page.querySelector('.bio .close').click();
    expect(page.querySelector('dialog').open).toBeFalse();
  });

  it('switches the profile and offers video only for the selected guide', () => {
    const fixture = render();
    const page = fixture.nativeElement;
    expect(page.querySelector('.actions button')).toBeTruthy();
    page.querySelectorAll('.guides button')[1].click();
    fixture.detectChanges();
    expect(page.querySelector('.actions a').getAttribute('href')).toBe('/avatar/arjun-patel');
    expect(page.querySelector('.actions button')).toBeNull();
  });

  it('keeps the directory usable when videos are offline', () => {
    const page = render(true).nativeElement;
    expect(page.querySelectorAll('.guides button').length).toBe(7);
    expect(page.querySelector('.actions a').getAttribute('href')).toBe('/avatar/zara-nkosi');
    expect(page.querySelector('.actions button')).toBeNull();
  });
});
