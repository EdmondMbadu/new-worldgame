import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { PrivacyComponent } from './privacy.component';

describe('Privacy policy', () => {
  it('keeps both policy statements and links to rights and support', () => {
    TestBed.configureTestingModule({
      declarations: [PrivacyComponent],
      imports: [RouterModule, TranslateModule.forRoot()],
      providers: [provideRouter([])],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(PrivacyComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement;
    expect(page.textContent).toContain('privacyPage.paragraph1');
    expect(page.textContent).toContain('privacyPage.paragraph2');
    expect(page.querySelector('a[href="/contact"]')).toBeTruthy();
    expect(page.querySelector('a[href="/intellectual-property"]')).toBeTruthy();
  });
});
