import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { NavbarModule } from '../../shared/navbar.module';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { SchoolService } from '../../services/school.service';
import { DataService } from '../../services/data.service';
import { LanguageService } from '../../services/language.service';
import { DiscussionNotificationsService } from '../../services/discussion-notifications.service';
import { DirectMessageService } from '../../services/direct-message.service';
import { SiteSettingsService } from '../../services/site-settings.service';
import { NavbarComponent } from './navbar.component';

describe('Shared navigation', () => {
  let fixture: ComponentFixture<NavbarComponent>;
  let nav: NavbarComponent;
  let root: HTMLElement;
  let users: BehaviorSubject<any>;
  let invites: jasmine.Spy;
  let solutions: jasmine.Spy;
  let people: jasmine.Spy;
  const member = { uid: 'member', email: 'member@example.test', firstName: 'Jo' };

  beforeEach(async () => {
    users = new BehaviorSubject(member);
    invites = jasmine.createSpy().and.returnValue(of([{ id: 'school' }]));
    solutions = jasmine.createSpy().and.returnValue(of([{ solutionId: 's', title: 'Garden' }]));
    people = jasmine.createSpy().and.returnValue(of([member]));
    await TestBed.configureTestingModule({
      imports: [NavbarModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: member, user$: users, searchUsers: people } },
        { provide: SolutionService, useValue: { searchPublishedSolutions: solutions } },
        { provide: SchoolService, useValue: { getPendingInvitesForEmail: invites } },
        { provide: DataService, useValue: {} },
        { provide: LanguageService, useValue: {
          currentLanguage: 'en', getLanguageOptions: () => [{code: 'en'}], languageChanges$: new Subject(),
        }},
        { provide: DiscussionNotificationsService, useValue: { watchUnreadCount: () => of(3) } },
        { provide: DirectMessageService, useValue: { watchUnreadCount: () => of(2) } },
        { provide: SiteSettingsService, useValue: { watchGsl2026BannerConfig: () => of({enabled:false}) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(NavbarComponent);
    nav = fixture.componentInstance;
    root = fixture.nativeElement;
    fixture.componentRef.setInput('email', member.email);
    fixture.detectChanges();
  });

  it('keeps the full brand visible and every destination available in both sidebar sizes', () => {
    const links = () => Array.from(root.querySelectorAll('#logo-sidebar a'), a => a.getAttribute('href'));
    const logo = root.querySelector<HTMLElement>('#logo-sidebar .brand')!;
    expect(logo.textContent).toContain('Global Solutions Lab');
    expect(logo.scrollWidth).toBeLessThanOrEqual(logo.parentElement!.clientWidth);
    const initial = links().filter(path => path !== '/blogs/new-features');
    expect(initial).toContain('/school-admin?sid=school');
    expect(initial).not.toContain('/discover');
    expect(initial.filter(path => path === '/solutions')).toHaveSize(1);
    expect(initial[initial.indexOf('/join-tournament') + 1]).toBe('/solutions');
    root.querySelector<HTMLButtonElement>('.rail-toggle')!.click();
    fixture.detectChanges();
    expect(links()).toEqual(initial);
    expect(root.querySelectorAll('#logo-sidebar')).toHaveSize(1);
    expect(root.querySelector('#logo-sidebar img')).toBeTruthy();
  });

  it('uses a dismissible drawer on pages that reserve a compact sidebar', () => {
    fixture.componentRef.setInput('sideBarBig', false);
    fixture.componentRef.setInput('sideBarSmall', true);
    fixture.detectChanges();
    nav.toggleAside();
    expect(root.querySelector('dialog[open] a[href="/problem-list-view"]')).toBeTruthy();
    nav.closeDrawer();
    expect(nav.sideBarBig).toBeFalse();
    expect(root.querySelector('dialog[open]')).toBeNull();
  });

  it('does not restart invitation listeners for profile updates', () => {
    users.next({ ...member, lastActiveAt: new Date().toISOString() });
    expect(invites).toHaveBeenCalledTimes(1);
    expect(nav.pendingInvitesCount).toBe(1);
    expect(root.querySelector('.bell b')?.textContent).toBe('5');
  });

  it('only looks up settled searches and cancels results immediately on clear', fakeAsync(() => {
    const late = new Subject<any[]>();
    people.and.returnValue(late);
    nav.searchControl.setValue('g');
    tick(250);
    expect(solutions).not.toHaveBeenCalled();
    nav.searchControl.setValue('ga');
    tick(100);
    nav.searchControl.setValue('garden');
    tick(230);
    expect(solutions).toHaveBeenCalledOnceWith('garden', 6);
    expect(people.calls.mostRecent().args).toEqual(['garden', 6]);
    nav.clearSearch();
    late.next([member]);
    expect(nav.filteredItems).toEqual([]);
    expect(nav.searchOpen).toBeFalse();
    expect(late.observed).toBeFalse();
  }));

  it('shows people while solutions load and preserves the active person', fakeAsync(() => {
    nav.searchControl.setValue('Jo');
    expect(nav.filteredItems[0].route).toEqual(['/profile']);
    nav.activeIndex = 0;
    tick(200);
    expect(nav.filteredItems.length).toBe(2);
    expect(nav.filteredItems[nav.activeIndex].route).toEqual(['/profile']);
  }));

  it('keeps people results usable when solution search fails', fakeAsync(() => {
    solutions.and.returnValue(throwError(() => new Error('offline')));
    nav.searchControl.setValue('Jo');
    tick(230);
    fixture.detectChanges();
    nav.searchKey(new KeyboardEvent('keydown', {key: 'ArrowDown'}));
    expect(nav.filteredItems[nav.activeIndex].route).toEqual(['/profile']);
    nav.dismissOnEscape();
    expect(nav.searchOpen).toBeFalse();
  }));

  it('supports custom public section links without signed-in controls', () => {
    fixture.componentRef.setInput('email', '');
    fixture.componentRef.setInput('pageSections', [{label: 'Schedule', id: 'schedule'}]);
    fixture.detectChanges();
    expect(root.querySelector('a[href="#schedule"]')).toBeTruthy();
    expect(root.querySelector('a[href="/login"]')).toBeTruthy();
    expect(root.querySelector('#logo-sidebar')).toBeNull();
  });
});
