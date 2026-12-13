import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { ArchivePicturesComponent } from './archive-pictures.component';

describe('Archive pictures', () => {
  function render(offline = false) {
    const items = ['new.jpg', 'WorldGame 1969.jpeg', '10608186_123_o.jpg', 'notes.txt'].map((name) => ({
      name,
      bucket: 'example.invalid',
      fullPath: 'archive-pictures-gsl/' + name,
    }));
    const listAll = () => (offline ? throwError(() => new Error('offline')) : of({ items }));
    TestBed.configureTestingModule({
      declarations: [ArchivePicturesComponent],
      imports: [RouterModule, TranslateModule.forRoot()],
      providers: [provideRouter([]), { provide: AngularFireStorage, useValue: { ref: () => ({ listAll }) } }],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(ArchivePicturesComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('includes new photos, ignores non-images and encodes storage paths', () => {
    const page = render();
    expect(page.visible().length).toBe(3);
    expect(page.visible()[0].url).toContain('archive-pictures-gsl%2FWorldGame%201969.jpeg');
    page.group.set('workshop');
    expect(page.visible().map((p) => p.id)).toEqual(['10608186']);
  });

  it('wraps in either direction and stops the slideshow', () => {
    const page = render();
    const dialog = document.createElement('dialog');
    spyOn(dialog, 'showModal');
    page.open(dialog, page.photos(), 0, true);
    page.move(-1);
    expect(page.current().id).toBe('new');
    page.move(1);
    expect(page.index()).toBe(0);
    page.stop();
    expect(page.playing()).toBeFalse();
  });

  it('ends the loading state when storage is unavailable', () => {
    const page = render(true);
    expect(page.loading()).toBeFalse();
    expect(page.failed()).toBeTrue();
  });
});
