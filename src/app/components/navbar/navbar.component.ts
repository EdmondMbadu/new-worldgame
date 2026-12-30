import {
  Component,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { AuthService } from 'src/app/services/auth.service';
import { FormControl } from '@angular/forms';
import { UrlTree } from '@angular/router';
import { GSL_2027_DATES } from 'src/app/utils/gsl-workshop-dates';
import {
  combineLatest,
  catchError,
  timer,
  tap,
  fromEvent,
  distinctUntilChanged,
  filter,
  startWith,
  map,
  of,
  switchMap,
  takeUntil,
  Subject,
} from 'rxjs';
import { Report } from '../../../../functions/src/shared/publications';
import { User } from 'src/app/models/user';
import { PublicationCatalog } from '../../services/publication-catalog';
import { DataService } from 'src/app/services/data.service';
import { DiscussionNotificationsService } from 'src/app/services/discussion-notifications.service';
import { SchoolService } from 'src/app/services/school.service';
import { LanguageService } from 'src/app/services/language.service';
import { environment } from 'environments/environments';
import { DirectMessageService } from 'src/app/services/direct-message.service';
import { SiteSettingsService } from 'src/app/services/site-settings.service';

interface NavbarSearchItem {
  type: 'solution' | 'person';
  id: string;
  title: string;
  subtitle: string;
  initials: string;
  route: any[];
  match?: string;
}

@Component({
    selector: 'app-navbar',
    templateUrl: './navbar.component.html',
    styleUrls: ['./navbar.component.css'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class NavbarComponent implements OnInit, OnDestroy {
  readonly workshopDates = GSL_2027_DATES;
  @Input() loggedOn: boolean = false;
  readonly icons = '/assets/img/lab-navigation.svg#';
  readonly adminLinks = [
    { path: '/solution-review', icon: 'shield', label: 'safetyReview' },
    { path: '/user-management', icon: 'profile', label: 'userManagement' },
    { path: '/generate-challenges', icon: 'start', label: 'generateChallenge' },
  ];
  @ViewChild('drawerDialog') drawerDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('languages') languages!: ElementRef<HTMLDialogElement>;
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  drawerOpen = false;
  tabletRail = false;
  dark = false;
  activeIndex = -1;
  searchOpen = false;
  peopleMode = false;
  private readonly searchMode = new Subject<boolean>();
  switchSearch(people:boolean) {
    this.filteredItems = [];
    this.peopleMode=people;
    this.searchMode.next(people);
    this.searchInput?.nativeElement.focus();
  }
  mobileSearchOpen = false;
  searchFailed = false;
  private readonly narrow = window.matchMedia('(max-width: 1023px)');


  @Input() current: string = 'pb-1  border-b-4';
  searchControl = new FormControl();
  @Input() path: string = '';
  @Input() colorTheme = '';
  @Input() firstName: string = '';
  @Input() lastName: string = '';
  @Input() email: string = '';
  showDropDown: boolean = false;
  publicMobileMenuOpen: boolean = false;
  filteredItems: NavbarSearchItem[] = [];
  isSearching: boolean = false;
  displayHamburgerHomeMenuClose: boolean = false;
  @Input() currentPageHome: boolean = false;
  @Input() sideBarBig: boolean = true;
  @Input() sideBarSmall: boolean = false;
  @Input() sidebarOnly: boolean = false;
  /** Opaque, compact top navigation for the solution reader. */
  @Input() readerMode = false;
  @Input() readerReturnUrl: string | UrlTree = '/home';
  @ViewChild('readerDesktopAccount') readerDesktopAccount?: ElementRef<HTMLButtonElement>;
  @ViewChild('readerMobileAccount') readerMobileAccount?: ElementRef<HTMLButtonElement>;
  @Input() currentPageEvaluation: boolean = false;
  @Input() currentPageDiscover: boolean = false;
  @Input() currentPagePending: boolean = false;
  @Input() currentPageAbout: boolean = false;
  @Input() currentPageJoinNow: boolean = false;
  @Input() currentPageSignIn: boolean = false;
  @Input() currentPageNews: boolean = false;
  @Input() currentPageTournament: boolean = false;
  @Input() currenPageLabBanner: boolean = true;
  @Input() showLoginButton: boolean = true;
  @Input() showLogo: boolean = true;
  /**
   * Optional in-page section links. When provided, they replace the default
   * landing-page links (About / How It Works / Impact) in the public navbar,
   * so standalone pages can point to their own sections.
   */
  @Input() pageSections: Array<{ label: string; id: string }> | null = null;
  profilePicturePath: string = '';

  hasSchoolAccess = false; // show link for admins OR invited students
  isSchoolAdmin = false;
  schoolRoute: any[] = ['/school-admin'];
  schoolQuery: any = {}; // { sid: '...' } when student only has an invite
  pendingInvitesCount = 0;
  unreadDiscussionNotificationCount = 0;
  unreadDirectMessageCount = 0;
  languageOptions: { code: string; labelKey: string }[] = [];
  currentLanguage = 'en';
  readonly canShowLanguageSwitcher = environment.enableLanguageSwitcher;
  private readonly destroy$ = new Subject<void>();
  private dmNotificationAudio?: HTMLAudioElement;
  private dmNotificationAudioUnlocked = false;
  private lastUnreadDirectMessageCount: number | null = null;
  private lastDmSoundAtMs = 0;
  private readonly dmSoundMinIntervalMs = 3000;
  private warnedInvitesUnavailable = false;
  private readonly unlockDmNotificationSound = () => {
    if (!this.dmNotificationAudio || this.dmNotificationAudioUnlocked) return;

    const audio = this.dmNotificationAudio;
    const previousVolume = audio.volume;
    audio.volume = 0;

    audio
      .play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = previousVolume;
        this.dmNotificationAudioUnlocked = true;
        this.removeDmSoundUnlockListeners();
      })
      .catch(() => {
        audio.volume = previousVolume;
      });
  };

  constructor(
    private change: ChangeDetectorRef,
    public auth: AuthService,
    private catalog: PublicationCatalog,
    private data: DataService,
    private schoolService: SchoolService,
    private languageService: LanguageService,
    private discussionNotifications: DiscussionNotificationsService,
    private directMessages: DirectMessageService,
    private siteSettings: SiteSettingsService,
    private element: ElementRef<HTMLElement>
  ) {}

  @Input() hoveredHomePath: string = ``;
  @Input() hoveredEvaluationPath: string = ``;
  @Input() hoveredTournamentPath: string = ``;
  @Input() hoveredManualPath: string = ``;
  @Input() hoveredPendingPath: string = ``;
  @Input() hoveredStartLabPath: string = ``;
  @Input() hoveredSolutionTourPath: string = ``;
  @Input() hoveredOtherAisPath: string = ``;
  @Input() hoveredSchoolAdmin: string = ``;
  @Input() hoveredDiscoverPath: string = ``;
  @Input() hoveredCollaboratePath: string = '';
  @Input() hoveredChallengeSpacesPath: string = '';

  beta: boolean = true;
  gsl2026: boolean = true;
  globalSolutionsLabBannerEnabled: boolean = false;
  @Input() showMoreOrLess = true;
  @Output() showMoreOrLessChange = new EventEmitter<boolean>();
  @Output() toggleAsideEvent = new EventEmitter<void>();


  toggleMoreOrLess() {
    this.showMoreOrLess = !this.showMoreOrLess;
    this.showMoreOrLessChange.emit(this.showMoreOrLess);
  }

  get showGsl2026Banner(): boolean {
    return this.gsl2026 && this.globalSolutionsLabBannerEnabled === true;
  }

  ngOnInit(): void {
    const syncLayout = () => {
      this.tabletRail = this.narrow.matches && (this.currentPageHome || this.currentPageDiscover);
      this.closeMenus();
      this.change.markForCheck();
    };
    this.tabletRail = this.narrow.matches && (this.currentPageHome || this.currentPageDiscover);
    fromEvent(this.narrow, 'change').pipe(takeUntil(this.destroy$)).subscribe(syncLayout);
    fromEvent(window.matchMedia('(max-width: 639px)'), 'change')
      .pipe(takeUntil(this.destroy$)).subscribe(syncLayout);

    this.languageOptions = this.languageService.getLanguageOptions();
    this.currentLanguage = this.languageService.currentLanguage;
    this.languageService.languageChanges$
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        this.currentLanguage = event.lang;
        this.change.markForCheck();
      });

    this.siteSettings
      .watchGsl2026BannerConfig()
      .pipe(takeUntil(this.destroy$))
      .subscribe((config) => {
        this.globalSolutionsLabBannerEnabled = config.enabled;
        this.change.markForCheck();
      });

    this.setThemeModeLogo();

    // Cancel immediately on every new term, including clear and Escape.
    combineLatest([
      this.searchControl.valueChanges.pipe(map(value => String(value || '').trim()), distinctUntilChanged()),
      this.searchMode.pipe(startWith(false)),
    ]).pipe(
      switchMap(([term,people]) => {
        this.activeIndex=-1;
        // Keep the panel geometry while typing. Pending rows are inert and
        // replaced together as soon as this query returns.
        this.searchFailed=false;
        this.searchOpen=this.isSearching=term.length>=2;
        this.change.markForCheck();
        if(!this.searchOpen) return of([] as NavbarSearchItem[]);
        const lookup=people
          ? timer(150).pipe(switchMap(()=>this.auth.searchUsers(term,8)),map(users=>users.filter(u=>u.uid).map(u=>this.toPersonSearchItem(u))))
          : timer(45).pipe(switchMap(()=>this.catalog.search(term,8)),map(hits=>hits.map(({row,author})=>this.toSolutionSearchItem(row,author))));
        return lookup.pipe(catchError(()=>{ this.searchFailed=true; return of([] as NavbarSearchItem[]); }));
      }),
      takeUntil(this.destroy$)
    ).subscribe(items => {
      const active = this.filteredItems[this.activeIndex];
      this.activeIndex = active ? items.findIndex(item => item.type === active.type && item.id === active.id) : -1;
      this.filteredItems = items;
      this.isSearching = false;
      this.change.markForCheck();
    });

    this.auth.user$
      .pipe(
        tap(user => {
          this.profilePicturePath = user?.profilePicture?.downloadURL || user?.profilePicPath || '';
          this.change.markForCheck();
        }),
        distinctUntilChanged((a, b) => a?.uid === b?.uid && a?.email === b?.email &&
          a?.role === b?.role && a?.schoolId === b?.schoolId),
        switchMap((u) => {
          const email = (u?.email || '').toLowerCase().trim();
          if (!email) return of({ user: u, invites: [] as any[] });
          return this.schoolService.getPendingInvitesForEmail(email).pipe(
            map((invites: any[]) => ({ user: u, invites })),
            catchError((error) => {
              if (!this.warnedInvitesUnavailable) {
                this.warnedInvitesUnavailable = true;
                console.warn(
                  'School invites are unavailable; continuing without invite data.',
                  error
                );
              }
              return of({ user: u, invites: [] as any[] });
            })
          );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe(({ user, invites }) => {
        this.change.markForCheck();
        if (!user) {
          this.isSchoolAdmin = false;
          this.hasSchoolAccess = false;
          this.pendingInvitesCount = 0;
          this.schoolQuery = {};
          return;
        }

        this.isSchoolAdmin = user.role === 'schoolAdmin';
        const hasSchoolId = !!user.schoolId;
        this.pendingInvitesCount = invites.length;
        this.hasSchoolAccess =
          this.isSchoolAdmin || hasSchoolId || invites.length > 0;
        this.schoolQuery =
          !hasSchoolId && invites.length > 0 ? { sid: invites[0].id } : {};
      });

    this.auth.user$
      .pipe(
        map((user) => user?.uid || ''),
        distinctUntilChanged(),
        switchMap((uid) =>
          uid ? this.discussionNotifications.watchUnreadCount(uid) : of(0)
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((count) => {
        this.unreadDiscussionNotificationCount = count;
        this.change.markForCheck();
      });

    this.auth.user$
      .pipe(
        map((user) => user?.uid || ''),
        distinctUntilChanged(),
        tap(uid => {
          this.lastUnreadDirectMessageCount = null;
          if (uid && !this.dmNotificationAudio) this.setupDmNotificationSound();
          if (!uid) {
            this.removeDmSoundUnlockListeners();
            this.dmNotificationAudio = undefined;
            this.dmNotificationAudioUnlocked = false;
          }
        }),
        switchMap((uid) =>
          uid ? this.directMessages.watchUnreadCount(uid) : of(0)
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((count) => {
        this.playDmNotificationSoundWhenUnreadIncreases(count);
        this.unreadDirectMessageCount = count;
        this.change.markForCheck();
      });
  }

  get discussionNotificationBadgeLabel(): string {
    return this.totalUnreadNotificationCount > 99 ? '99+' : String(this.totalUnreadNotificationCount);
  }

  get totalUnreadNotificationCount(): number {
    return this.unreadDiscussionNotificationCount + this.unreadDirectMessageCount;
  }

  get schoolNavLabel(): string {
    return this.isSchoolAdmin ? 'navbar.schoolAdminPage' : 'navbar.schoolDashboard';
  }

  setThemeModeLogo() {
    try {
      this.dark = localStorage.getItem('theme') === 'dark';
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
      this.dark = false;
    }
  }

  get currentSection(): string {
    if (this.hoveredHomePath) return 'home';
    if (this.hoveredPendingPath) return 'workspace';
    if (this.hoveredStartLabPath) return 'start';
    if (this.hoveredChallengeSpacesPath) return 'spaces';
    if (this.hoveredManualPath) return 'book';
    if (this.hoveredEvaluationPath) return 'evaluation';
    if (this.hoveredCollaboratePath) return 'join';
    if (this.hoveredTournamentPath) return 'trophy';
    if (this.hoveredDiscoverPath) return 'globe';
    if (this.hoveredSolutionTourPath) return 'tour';
    if (this.hoveredOtherAisPath) return 'ai';
    return '';
  }

  toggleAside(): void {
    // Pages with a fixed content inset use a temporary drawer instead of covering the page.
    if (this.tabletRail || (this.sidebarOnly && window.innerWidth <= 880) ||
        (!this.sideBarBig && !this.toggleAsideEvent.observed)) {
      this.openDrawer();
      return;
    }
    this.closeMenus();
    this.sideBarBig = !this.sideBarBig;
    this.sideBarSmall = !this.sideBarBig;
    this.toggleAsideEvent.emit();
  }

  openDrawer(): void {
    this.closeMenus();
    this.drawerOpen = true;
    this.change.detectChanges();
    this.drawerDialog?.nativeElement.showModal();
  }

  closeDrawer(): void {
    this.drawerDialog?.nativeElement.close();
    this.drawerOpen = false;
  }

  openAccount(mobile: boolean): void {
    const wasOpen = mobile ? this.displayHamburgerHomeMenuClose : this.showDropDown;
    this.closeMenus();
    this.displayHamburgerHomeMenuClose = mobile && !wasOpen;
    this.showDropDown = !mobile && !wasOpen;
  }

  logOut(): void {
    this.closeMenus();
    this.auth.logout();
  }

  scrollToPageSection(id: string, event?: Event) {
    if (typeof document === 'undefined') {
      return;
    }
    const target = document.getElementById(id);
    if (!target) {
      return;
    }
    event?.preventDefault();
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  focusSearch(): void {
    if(!this.peopleMode) this.catalog.warm();
    this.showDropDown = this.displayHamburgerHomeMenuClose = false;
    this.searchOpen = String(this.searchControl.value || '').trim().length >= 2;
  }

  openMobileSearch(): void {
    this.closeMenus();
    this.mobileSearchOpen = true;
    this.change.detectChanges();
    this.searchInput?.nativeElement.focus({ preventScroll: true });
  }

  clearSearch(): void {
    if (this.searchControl.value) this.searchControl.setValue('');
    if(this.peopleMode){ this.peopleMode=false; this.searchMode.next(false); }
    this.searchOpen = this.mobileSearchOpen = false;
    this.activeIndex = -1;
  }

  searchKey(event: KeyboardEvent): void {
    const size = this.filteredItems.length;
    if (this.isSearching || !size || event.isComposing) return;
    const option = (index: number) =>
      this.element.nativeElement.querySelector<HTMLElement>('#nav-result-' + index);
    if (event.key === 'Enter') {
      event.preventDefault();
      option(Math.max(this.activeIndex, 0))?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const forward = event.key === 'ArrowDown';
      this.activeIndex = this.activeIndex < 0 ? (forward ? 0 : size - 1)
        : (this.activeIndex + (forward ? 1 : -1) + size) % size;
      option(this.activeIndex)?.scrollIntoView({ block: 'nearest' });
    }
  }

  private toSolutionSearchItem(row:Report,match?:string):NavbarSearchItem {
    return {type:'solution',id:String(row.i),title:row.t,match,
      subtitle:row.names.filter(name=>name!==match).join(', '),
      initials:this.getInitialsFromText(row.t),
      route:row.s?['/solutions',row.s]:['/solution-view',row.i]};
  }

  private toPersonSearchItem(user: User): NavbarSearchItem {
    const name =
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      user.email ||
      'Global Solutions Lab member';
    const isCurrentUser = user.uid === this.auth.currentUser?.uid;

    return {
      type: 'person',
      id: user.uid || user.email || name,
      title: name,
      subtitle: user.email || 'Person',
      initials: this.getInitialsFromText(name || user.email || 'P'),
      route: isCurrentUser ? ['/profile'] : ['/user-profile', user.uid],
    };
  }

  private getInitialsFromText(text: string): string {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }

  lightMode() {
    try {
      localStorage.setItem('theme', 'light');
      if (this.currentPageHome) localStorage.setItem('gsl.theme', 'light');
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }
    this.applyTheme();
    this.dark = false;
  }

  darkMode() {
    try {
      localStorage.setItem('theme', 'dark');
      if (this.currentPageHome) localStorage.setItem('gsl.theme', 'dark');
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }
    this.applyTheme();
    this.dark = true;
  }

  ngOnDestroy(): void {
    this.removeDmSoundUnlockListeners();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupDmNotificationSound(): void {
    if (typeof Audio === 'undefined') return;

    this.dmNotificationAudio = new Audio();
    this.dmNotificationAudio.preload = 'none';
    this.dmNotificationAudio.src = '/assets/sounds/live-chat.mp3';
    this.dmNotificationAudio.volume = 0.55;

    if (typeof document === 'undefined') return;
    document.addEventListener('pointerdown', this.unlockDmNotificationSound);
    document.addEventListener('keydown', this.unlockDmNotificationSound);
  }

  private removeDmSoundUnlockListeners(): void {
    if (typeof document === 'undefined') return;
    document.removeEventListener('pointerdown', this.unlockDmNotificationSound);
    document.removeEventListener('keydown', this.unlockDmNotificationSound);
  }

  private playDmNotificationSoundWhenUnreadIncreases(count: number): void {
    const previous = this.lastUnreadDirectMessageCount;
    this.lastUnreadDirectMessageCount = count;

    if (previous === null || count <= previous) return;
    if (typeof document !== 'undefined' && !document.hidden && document.hasFocus()) {
      return;
    }

    const now = Date.now();
    if (now - this.lastDmSoundAtMs < this.dmSoundMinIntervalMs) return;

    const audio = this.dmNotificationAudio;
    if (!audio) return;

    this.lastDmSoundAtMs = now;
    audio.currentTime = 0;
    audio.play().catch(() => {
      this.dmNotificationAudioUnlocked = false;
    });
  }

  openLanguageDialog(): void {
    this.closeMenus();
    this.languages.nativeElement.showModal();
  }

  closeLanguageDialog(): void {
    this.languages.nativeElement.close();
  }

  selectLanguage(language: string): void {
    this.languageService.use(language);
    this.closeLanguageDialog();
  }

  getLanguageDisplayName(language: string): string {
    return language === 'fr' ? 'Français' : 'English (US)';
  }

  closeMenus(): void {
    this.publicMobileMenuOpen = this.showDropDown = this.displayHamburgerHomeMenuClose = false;
    if (this.drawerOpen) this.closeDrawer();
    this.clearSearch();
  }

  @HostListener('document:keydown.escape')
  dismissOnEscape(): void {
    const trigger = this.showDropDown ? this.readerDesktopAccount :
      this.displayHamburgerHomeMenuClose ? this.readerMobileAccount : undefined;
    this.closeMenus();
    trigger?.nativeElement.focus({preventScroll: true});
  }

  @HostListener('document:click', ['$event'])
  dismissMenus(event: MouseEvent): void {
    const target = event.target as Element;
    if (!this.element.nativeElement.contains(target)) {
      this.closeMenus();
      return;
    }
    if (!target.closest?.('.account')) this.showDropDown = this.displayHamburgerHomeMenuClose = false;
    if (!target.closest?.('.lookup, .compact-search')) this.clearSearch();
  }

  applyTheme() {
    let userTheme = null;
    try {
      userTheme = localStorage.getItem('theme'); // 'light', 'dark', or null
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }

    this.data.setTheme(userTheme);

    if (userTheme === 'dark') {
      this.dark = true;
      document.documentElement.classList.add('dark');
    } else if (userTheme === 'light') {
      this.dark = false;
      document.documentElement.classList.remove('dark');
    } else {
      // Apply OS preference only if no user preference is set
      const osPrefersDark = window.matchMedia(
        '(prefers-color-scheme: dark)'
      ).matches;
      if (osPrefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
      }
    }
  }
}
