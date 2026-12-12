import { Component, DestroyRef, ElementRef, inject, OnInit, ViewChild } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { WelcomeStepsComponent } from '../welcome-steps/welcome-steps.component';
import { AuthService } from 'src/app/services/auth.service';
import { LanguageService } from 'src/app/services/language.service';

@Component({
  selector: 'app-welcome',
  templateUrl: './welcome.component.html',
  styleUrl: './welcome.component.css',
  imports: [
    UpperCasePipe,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    TranslateModule,
    WelcomeStepsComponent,
  ],
})
export class WelcomeComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly lifecycle = inject(DestroyRef);
  readonly language = inject(LanguageService);
  @ViewChild('stage') stage!: ElementRef<HTMLElement>;

  readonly steps = ['focus', 'interests', 'account', 'terms', 'verify'] as const;
  step = 0;
  focus = '';
  goals: number[] = [];
  showPassword = false;
  busy: 'register' | 'verify' | 'resend' | null = null;
  error = '';
  notice = '';
  verification = 'instructions';
  private readonly forms = inject(FormBuilder).nonNullable;
  readonly account = this.forms.group(
    {
      firstName: ['', [Validators.required, Validators.pattern(/\S/)]],
      lastName: ['', [Validators.required, Validators.pattern(/\S/)]],
      email: ['', [Validators.required, Validators.email, Validators.pattern(/@.+\..+/)]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required],
    },
    {
      validators: (group) =>
        group.value.password === group.value.confirmPassword ? null : { mismatch: true },
    },
  );
  readonly agreements = this.forms.group({
    terms: [false, Validators.requiredTrue],
    evaluator: [false, Validators.requiredTrue],
    fun: [false, Validators.requiredTrue],
  });

  ngOnInit() {
    window.scrollTo(0, 0);
  }

  get stepKey() {
    return this.steps[this.step];
  }

  get blocked() {
    if (this.busy) return true;
    switch (this.stepKey) {
      case 'focus':
        return !this.focus;
      case 'interests':
        return !this.goals.length;
      case 'terms':
        return this.agreements.invalid;
      default:
        return false;
    }
  }

  get actionKey() {
    if (this.busy === 'register') return 'welcomeFlow.verification.preparingButton';
    if (this.busy === 'verify') return 'welcomeFlow.verification.checking';
    if (this.stepKey === 'verify') return 'welcomeFlow.verification.confirmButton';
    if (this.stepKey === 'terms') return 'welcomeFlow.create';
    return 'welcomeFlow.buttons.continue';
  }

  private move(step: number) {
    this.error = this.notice = '';
    this.showPassword = false;
    this.step = step;
    requestAnimationFrame(() => {
      if (this.lifecycle.destroyed) return;
      window.scrollTo({ top: 0, behavior: 'instant' });
      const stage = this.stage.nativeElement;
      stage.querySelector('h1')?.focus({ preventScroll: true });
      if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        stage.querySelector('form')?.animate(
          [
            { opacity: 0.35, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 200, easing: 'ease-out' },
        );
      }
    });
  }

  back() {
    if (!this.busy && this.step > 0 && this.stepKey !== 'verify') this.move(this.step - 1);
  }

  async next() {
    if (this.blocked) return;
    if (this.stepKey === 'verify') return this.verify();
    if (this.stepKey === 'terms') return this.register();
    if (this.stepKey === 'account' && this.account.invalid) {
      this.account.markAllAsTouched();
      const invalid = this.stage.nativeElement.querySelector<HTMLInputElement>(
        'input.ng-invalid, input[name=confirmPassword]',
      );
      invalid?.focus();
      return;
    }
    this.move(this.step + 1);
  }

  private async register() {
    if (this.account.invalid || !this.focus || !this.goals.length) return;
    const { firstName, lastName, email, password } = this.account.getRawValue();
    this.busy = 'register';
    this.error = '';
    try {
      const result = await this.auth.register(
        firstName.trim(),
        lastName.trim(),
        email.trim(),
        password,
        this.translate.instant('welcomeFlow.focus.options.' + this.focus),
        this.goals.map((number) => 'sdg' + number),
      );
      if (this.lifecycle.destroyed) return;
      this.account.patchValue({ password: '', confirmPassword: '' });
      if (result.status === 'recovered-verified') {
        await this.router.navigate(['/login'], {
          queryParams: { accountRecovered: result.profileRepaired ? 'repaired' : 'verified' },
        });
        return;
      }
      if (result.verificationSent === false) this.verification = 'recent';
      else if (result.status === 'recovered-unverified') {
        this.verification = result.profileRepaired ? 'recoveredUnverified' : 'existingUnverified';
      }
      this.move(this.steps.length - 1);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/existing-account-sign-in-required' || code === 'auth/email-already-in-use') {
        this.error = 'welcomeFlow.existing';
      } else if (code === 'auth/weak-password' || code === 'auth/invalid-email') {
        this.move(this.steps.indexOf('account'));
        this.error = code === 'auth/weak-password' ? 'welcomeFlow.weak' : 'welcomeFlow.invalidEmail';
      } else {
        this.error = 'welcomeFlow.toasts.failure';
      }
    } finally {
      this.busy = null;
    }
  }

  private async verify() {
    this.busy = 'verify';
    this.notice = this.error = '';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.lifecycle.destroyed) return;
        const verified = await this.auth.syncEmailVerified();
        if (this.lifecycle.destroyed) return;
        if (verified) {
          await this.router.navigate(['/home']);
          return;
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 700));
      }
      this.error = 'welcomeFlow.verification.notVerified';
    } catch {
      this.error = 'welcomeFlow.verification.error';
    } finally {
      this.busy = null;
    }
  }

  async resend() {
    if (this.busy) return;
    this.busy = 'resend';
    this.notice = this.error = '';
    try {
      await this.auth.resendVerificationEmail();
      this.notice = 'welcomeFlow.verification.emailResent';
    } catch {
      this.error = 'welcomeFlow.verification.resendError';
    } finally {
      this.busy = null;
    }
  }
}
