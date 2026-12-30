import { isPlatformBrowser } from '@angular/common';
import { Component, Inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

// The published reports are standalone documents. Hosting can navigate to
// them directly. Only the dev server needs to check for an Angular fallback.
@Component({
  selector: 'app-solutions-launcher',
  standalone: true,
  host: {'[attr.data-library-pending]': "missing ? null : ''"},
  template: `
    @if (missing) {
      <div role="alert">
        <p>The library couldn’t be opened.</p>
        <button type="button" (click)="open()">Try again</button>
        <a href="/home">Back to home</a>
      </div>
    }
  `,
  styles: `
    :host {
      display:grid; place-items:center; min-height:100dvh; padding:2rem;
      background:var(--lab-paper); color:var(--lab-ink); font:15px/1.6 var(--lab-sans);
    }
    p {font:32px/1.15 var(--lab-serif); margin-bottom:16px}
    button,a {color:var(--lab-teal); margin-right:1rem; text-decoration:underline}
  `,
})
export class SolutionsLauncherComponent implements OnInit, OnDestroy {
  missing = false;
  private destroyed = false;

  constructor(
    @Inject(PLATFORM_ID) private platformId: object,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) void this.open();
  }

  ngOnDestroy(): void { this.destroyed = true; }

  async open(): Promise<void> {
    this.missing = false;
    const slug = this.route.snapshot.paramMap.get('slug');
    const folder = slug && /^[a-z0-9-]{1,80}$/.test(slug) ? '/solutions/' + slug + '/' : '/solutions/';
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    const target = (local ? folder + 'index.html' : folder) + location.search + location.hash;
    try {
      if (local) {
        const response = await fetch(target, {signal: AbortSignal.timeout(10000)});
        if (!response.ok || !(await response.text()).includes('gsl-solutions-library')) {
          this.missing = true;
          return;
        }
      }
      if (!this.destroyed) location.replace(target);
    } catch {
      this.missing = true;
    }
  }
}
