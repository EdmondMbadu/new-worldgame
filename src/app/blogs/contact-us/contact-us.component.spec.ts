import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ContactUsComponent } from './contact-us.component';

describe('Contact the Lab', () => {
  it('prepares an email for the existing inbox and encodes the chosen subject', () => {
    TestBed.configureTestingModule({
      declarations: [ContactUsComponent],
      imports: [TranslateModule.forRoot()],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('en', { contactPage: { topics: ['Demo & workshop'] } });
    i18n.use('en');
    const fixture = TestBed.createComponent(ContactUsComponent);
    fixture.detectChanges();
    const link = new URL(fixture.nativeElement.querySelector('.letter a').href);
    expect(link.protocol).toBe('mailto:');
    expect(link.pathname).toBe('newworld@newworld-game.org');
    expect(link.searchParams.get('subject')).toContain('Demo & workshop');
  });
});
