import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from 'src/app/services/auth.service';
import { LanguageService } from 'src/app/services/language.service';
import { WelcomeComponent } from './welcome.component';

describe('WelcomeComponent', () => {
  let fixture: ComponentFixture<WelcomeComponent>;
  let page: WelcomeComponent;
  let auth: jasmine.SpyObj<AuthService>;
  let navigate: jasmine.Spy;
  const account = {
    firstName: 'Alex',
    lastName: 'Rivera',
    email: 'alex@example.test',
    password: 'example',
    confirmPassword: 'example',
  };

  beforeEach(async () => {
    auth = jasmine.createSpyObj('AuthService', ['register', 'syncEmailVerified', 'resendVerificationEmail']);
    await TestBed.configureTestingModule({
      imports: [WelcomeComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: LanguageService, useValue: { currentLanguage: 'en' } },
      ],
    }).compileComponents();
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(WelcomeComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  function click(selector: string) {
    fixture.nativeElement.querySelector(selector).click();
    fixture.detectChanges();
  }

  function openAccount() {
    click('.choices label');
    click('button.next');
    click('.goals label:nth-child(7)');
    click('button.next');
    expect(page.stepKey).toBe('account');
  }

  function openTerms() {
    openAccount();
    page.account.setValue(account);
    click('button.next');
    expect(page.stepKey).toBe('terms');
    expect(page.blocked).toBeTrue();
    page.agreements.setValue({ terms: true, evaluator: true, fun: true });
  }

  it('keeps choices and typed details when revisiting a step', () => {
    expect(page.blocked).toBeTrue();
    openAccount();
    page.account.setValue(account);
    click('.progress button');
    expect(fixture.nativeElement.querySelectorAll('.goals input:checked')).toHaveSize(1);
    click('.progress button');
    expect(fixture.nativeElement.querySelector('.choices input:checked').value).toBe('solutions');
    click('button.next');
    click('button.next');
    expect(page.account.getRawValue()).toEqual(account);
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('keeps incomplete or mismatched details on the account step', () => {
    openAccount();
    for (const change of [
      { firstName: ' ' },
      { email: 'not-an-address' },
      { password: 'abc', confirmPassword: 'abc' },
      { confirmPassword: 'different' },
    ]) {
      page.account.setValue({ ...account, ...change });
      click('button.next');
      expect(page.stepKey).toBe('account');
    }
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('waits for one registration before verification and sends the existing goal format', async () => {
    openTerms();
    auth.register.and.resolveTo({ status: 'created', profileRepaired: true, verificationSent: true });
    const submission = page.next();
    void page.next();
    page.back();
    expect(page.stepKey).toBe('terms');
    expect(auth.register).toHaveBeenCalledOnceWith(
      'Alex',
      'Rivera',
      'alex@example.test',
      'example',
      'welcomeFlow.focus.options.solutions',
      ['sdg7'],
    );
    await submission;
    expect(page.stepKey).toBe('verify');
    expect(page.account.controls.password.value).toBe('');
    auth.resendVerificationEmail.and.resolveTo();
    await page.resend();
    expect(page.notice).toContain('emailResent');
    auth.syncEmailVerified.and.resolveTo(true);
    await page.next();
    expect(navigate).toHaveBeenCalledWith(['/home']);
  });

  it('shows the error on the same step and supports recovery on retry', async () => {
    openTerms();
    auth.register.and.rejectWith({ code: 'auth/existing-account-sign-in-required' });
    await page.next();
    expect(page.stepKey).toBe('terms');
    expect(page.error).toBe('welcomeFlow.existing');
    expect(page.blocked).toBeFalse();
    auth.register.and.resolveTo({ status: 'recovered-verified', profileRepaired: true });
    await page.next();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { accountRecovered: 'repaired' } });
  });

  it('keeps a recovered account on verification and handles failed resends', async () => {
    openTerms();
    auth.register.and.resolveTo({
      status: 'recovered-unverified',
      profileRepaired: false,
      verificationSent: false,
    });
    await page.next();
    expect(page.stepKey).toBe('verify');
    expect(page.verification).toBe('recent');
    auth.resendVerificationEmail.and.rejectWith(new Error('offline'));
    await page.resend();
    expect(page.error).toContain('resendError');
    auth.syncEmailVerified.and.rejectWith(new Error('offline'));
    await page.next();
    expect(navigate).not.toHaveBeenCalled();
    expect(page.error).toContain('verification.error');
  });
});
