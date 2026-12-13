import { Component, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-contact-us',
  templateUrl: './contact-us.component.html',
  styleUrl: './contact-us.component.css',
  standalone: false,
})
export class ContactUsComponent {
  private readonly translate = inject(TranslateService);
  readonly ourEmail = 'newworld@newworld-game.org';
  readonly feedback = signal('');

  mailto(topic: string) {
    const subject = 'Global Solutions Lab — ' + this.translate.instant(topic);
    return 'mailto:' + this.ourEmail + '?subject=' + encodeURIComponent(subject);
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.ourEmail);
      this.feedback.set('contactPage.copied');
    } catch {
      this.feedback.set('contactPage.failed');
    }
  }
}
