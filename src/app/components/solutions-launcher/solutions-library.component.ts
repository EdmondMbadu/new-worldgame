import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { NavbarModule } from '../../shared/navbar.module';
import { SolutionsLauncherComponent } from './solutions-launcher.component';

// The public document owns the catalogue, its styles and search index. The app
// owns member navigation and the address bar, including filter history.
@Component({
  standalone: true,
  imports: [NavbarModule, SolutionsLauncherComponent],
  template: `
    @if (user(); as member) {
      <app-navbar [sideBarSmall]="true" [sideBarBig]="false" [email]="member.email || ''"
        [firstName]="member.firstName || ''" [lastName]="member.lastName || ''"
        path="home" current="" />
      <iframe #library data-gsl-library title="Solutions Library" src="/solutions/index.html"
        (libraryFilters)="updateFilters($event)"></iframe>
    } @else if (user() === null) {
      <app-solutions-launcher />
    }
  `,
  styles: `
    :host { display: block; background: var(--lab-paper); min-height: 100dvh; }
    iframe {
      position: fixed; inset: 78px 0 0 64px; width: calc(100% - 64px);
      height: calc(100dvh - 78px); border: 0; background: var(--lab-paper);
    }
    @media (max-width:639px) {
      iframe { inset: 72px 0 0; width: 100%; height: calc(100dvh - 72px); }
    }
  `,
})
export class SolutionsLibraryComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly user = toSignal(inject(AuthService).user$);
  @ViewChild('library') private library?: ElementRef<HTMLIFrameElement>;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(() => {
      this.library?.nativeElement.contentWindow?.dispatchEvent(new Event('libraryLocation'));
    });
  }

  updateFilters(event: Event) {
    const { search, replace } = (event as CustomEvent<{search: string; replace: boolean}>).detail;
    const params = new URLSearchParams(search);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: params.get('q'), area: params.get('area'), sdg: params.get('sdg') },
      replaceUrl: replace,
    });
  }
}
