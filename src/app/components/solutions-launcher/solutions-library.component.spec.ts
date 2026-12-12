import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { NavbarModule } from '../../shared/navbar.module';
import { SolutionsLauncherComponent } from './solutions-launcher.component';
import { SolutionsLibraryComponent } from './solutions-library.component';

describe('Solutions library navigation', () => {
  let user$: BehaviorSubject<{email: string} | null | undefined>;

  beforeEach(() => {
    user$ = new BehaviorSubject<{email: string} | null | undefined>(undefined);
    TestBed.configureTestingModule({
      imports: [SolutionsLibraryComponent],
      providers: [provideRouter([]), {provide: AuthService, useValue: {user$}}],
    }).overrideComponent(SolutionsLibraryComponent, {
      remove: {imports: [NavbarModule, SolutionsLauncherComponent]},
      add: {schemas: [CUSTOM_ELEMENTS_SCHEMA]},
    });
  });

  it('waits for authentication and shows exactly one navigation layout', () => {
    const fixture = TestBed.createComponent(SolutionsLibraryComponent);
    const view = fixture.nativeElement;
    fixture.detectChanges();
    expect(view.querySelector('app-navbar, app-solutions-launcher')).toBeNull();
    user$.next({email: 'member@example.test'});
    fixture.detectChanges();
    expect(view.querySelector('app-navbar')).toBeTruthy();
    expect(view.querySelector('iframe')?.getAttribute('src')).toBe('/solutions/index.html');
    expect(view.querySelector('app-solutions-launcher')).toBeNull();
    user$.next(null);
    fixture.detectChanges();
    expect(view.querySelector('app-solutions-launcher')).toBeTruthy();
    expect(view.querySelector('app-navbar, iframe')).toBeNull();
  });

  it('preserves search, area and SDG in the address while typing replaces history', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(SolutionsLibraryComponent);
    for (const replace of [true, false]) {
      fixture.componentInstance.updateFilters(new CustomEvent('libraryFilters', {
        detail: {search: 'q=solar+power&area=energy&sdg=7', replace},
      }));
      expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
        queryParams: {q: 'solar power', area: 'energy', sdg: '7'}, replaceUrl: replace,
      }));
    }
  });
});
