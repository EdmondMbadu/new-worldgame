import { isPlatformBrowser } from '@angular/common';
import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

// /solutions is a standalone document (see the solutions/ folder), not part of
// this app. Hosting serves its pages directly. This component only exists so
// that an in-app link, the old /blogs/solution-libraries address, or ng serve
// (which falls back to Angular for folder addresses) still land on the real page.
//
// Like the Unmet launcher, it confirms the static page is really there before
// handing over, so an unbuilt page can't send the browser round in a loop.
@Component({
  selector: 'app-solutions-launcher',
  standalone: true,
  template: `
    <div class="missing" [hidden]="!missing">
      <p class="title">The Solutions Library has not been built yet.</p>
      <p>Stop the dev server, then run <code>npm start</code> again. It builds the library before serving.</p>
      <p>Or build it on its own with <code>npm run solutions:build</code>.</p>
    </div>
  `,
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: grid;
        place-items: center;
        background: #faf9f6;
        color: #17171b;
        font: 15px/1.6 system-ui, sans-serif;
      }
      .missing {
        max-width: 30rem;
        padding: 2rem;
      }
      .title {
        font-size: 1.4rem;
        margin: 0 0 0.75rem;
      }
      code {
        font-family: ui-monospace, Menlo, monospace;
        color: #0b6e6e;
      }
    `,
  ],
})
export class SolutionsLauncherComponent implements OnInit {
  missing = false;

  constructor(
    @Inject(PLATFORM_ID) private platformId: object,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const slug = this.route.snapshot.paramMap.get('slug');
    const folder = slug && /^[a-z0-9-]{1,80}$/.test(slug) ? `/solutions/${slug}/` : '/solutions/';
    const page = `${folder}index.html`;
    fetch(page, { cache: 'no-store' })
      .then((response) => (response.ok ? response.text() : ''))
      .then((html) => {
        // The real pages carry this marker; Angular's own index.html does not.
        if (html.includes('gsl-solutions-library')) {
          // Hosting serves the folder address itself; ng serve only serves the file.
          const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
          window.location.replace((local ? page : folder) + window.location.search + window.location.hash);
        } else if (slug) {
          window.location.replace('/solutions/');
        } else {
          this.missing = true;
        }
      })
      .catch(() => {
        this.missing = true;
      });
  }
}
