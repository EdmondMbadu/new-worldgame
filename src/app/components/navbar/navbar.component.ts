import {
  Component,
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
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  switchMap,
  takeUntil,
  Subject,
} from 'rxjs';
import { Solution } from 'src/app/models/solution';
import { ChallengePage, User } from 'src/app/models/user';
import { SolutionService } from 'src/app/services/solution.service';
import { DataService } from 'src/app/services/data.service';
import { ChallengesService } from 'src/app/services/challenges.service';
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
}

@Component({
    selector: 'app-navbar',
    templateUrl: './navbar.component.html',
    styleUrls: ['./navbar.component.css'],
    standalone: false
})
export class NavbarComponent implements OnInit, OnDestroy {
  readonly workshopDates = GSL_2027_DATES;
  @Input() loggedOn: boolean = false;
  dark: boolean = false;

  @Input() current: string = 'pb-1  border-b-4';
  searchControl = new FormControl();
  showThemeDropDown: boolean = false;
  @Input() path: string = '';
  companyDropDown: boolean = false;
  @Input() colorTheme = '';
  @Input() firstName: string = '';
  @Input() lastName: string = '';
  @Input() email: string = '';
  showDropDown: boolean = false;
  publicMobileMenuOpen: boolean = false;
  filteredItems: NavbarSearchItem[] = [];
  isSearching: boolean = false;
  displayHamburgerMenu: boolean = true;
  displayHamburgerMenuClose: boolean = false;
  displayHamburgerHomeMenu: boolean = true;
  displayHamburgerHomeMenuClose: boolean = false;
  @Input() currentPageHome: boolean = false;
  resourcesMenu: boolean = false;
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
  showLanguageDialog = false;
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
    public auth: AuthService,
    private solution: SolutionService,
    private data: DataService,
    private challenge: ChallengesService,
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
  lab: boolean = true;
  gsl2026: boolean = true;
  globalSolutionsLabBannerEnabled: boolean = false;
  solutionDropDown = false;
  guideDropDown = false;
  @Input() showMoreOrLess!: boolean;
  @Output() showMoreOrLessChange = new EventEmitter<boolean>();
  @Output() toggleAsideEvent = new EventEmitter<void>();

  userChallengePages: ChallengePage[] = [];
  showMyPages: boolean = false; // Control visibility of "My Pages"

  toggleMoreOrLess() {
    this.showMoreOrLess = !this.showMoreOrLess;
    this.showMoreOrLessChange.emit(this.showMoreOrLess);
  }

  get showGsl2026Banner(): boolean {
    return this.gsl2026 && this.globalSolutionsLabBannerEnabled === true;
  }

  ngOnInit(): void {
    this.setupDmNotificationSound();

    this.languageOptions = this.languageService.getLanguageOptions();
    this.currentLanguage = this.languageService.currentLanguage;
    this.languageService.languageChanges$
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        this.currentLanguage = event.lang;
      });

    this.siteSettings
      .watchGsl2026BannerConfig()
      .pipe(takeUntil(this.destroy$))
      .subscribe((config) => {
        this.globalSolutionsLabBannerEnabled = config.enabled;
      });

    this.setThemeModeLogo();

    this.filteredItems = [];

    if (this.email) {
      // Only load profile picture - NOT all solutions and users
      this.profilePicturePath = this.auth.currentUser?.profilePicture?.downloadURL || this.auth.currentUser?.profilePicPath || '';
    }

    // Efficient on-demand search: only queries when user types
    this.searchControl.valueChanges
      .pipe(
        debounceTime(300),
        map((value) => String(value || '').trim()),
        distinctUntilChanged(),
        switchMap((value) => {
          if (!value || value.length < 2) {
            this.isSearching = false;
            return of([]);
          }
          this.isSearching = true;
          return combineLatest([
            this.solution.searchPublishedSolutions(value, 6),
            this.auth.searchUsers(value, 6),
          ]).pipe(
            map(([solutions, users]) => [
              ...solutions.map((solution) =>
                this.toSolutionSearchItem(solution)
              ),
              ...users
                .filter((user) => !!user.uid)
                .map((user) => this.toPersonSearchItem(user)),
            ]),
            map((items) => items.slice(0, 8)),
            catchError((error) => {
              console.error('Navbar search failed:', error);
              return of([]);
            })
          );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((results) => {
        this.filteredItems = results;
        this.isSearching = false;
      });

    // these are the challengePages that this user has if they have any.

    // Combine challenges (authored + participant) without duplicates
    combineLatest([
      this.challenge.getAllChallengePagesByThisUser(),
      this.challenge.getAllChallengesWhereUserIsParticipant(),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([authoredChallenges, participantChallenges]) => {
      // Merge the two arrays
      const merged = [...authoredChallenges, ...participantChallenges];

      // Remove duplicates (assuming ChallengePage has an 'id' property)
      // Option 1: Using Map
      const uniqueChallenges = [
        ...new Map(
          merged.map((challenge) => [challenge.challengePageId, challenge])
        ).values(),
      ];

      // Option 2: Using a Set (if 'id' is guaranteed unique)
      // const uniqueChallenges = Array.from(new Set(merged.map(ch => ch.id)))
      //   .map(id => merged.find(ch => ch.id === id)!);

      this.userChallengePages = uniqueChallenges;
      this.showMyPages = this.userChallengePages.length > 0;
      });

    this.isSchoolAdmin = this.auth.currentUser?.role === 'schoolAdmin';
    // Watch current user & invites to decide link visibility + query param
    // Make isSchoolAdmin reactive to the live user
    this.auth.user$
      .pipe(
        switchMap((u) => {
          if (!u) return of({ user: null, invites: [] as any[] });

          const email = (u.email || '').toLowerCase().trim();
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
        this.profilePicturePath = user?.profilePicture?.downloadURL || user?.profilePicPath || '';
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
      });

    this.auth.user$
      .pipe(
        map((user) => user?.uid || ''),
        distinctUntilChanged(),
        switchMap((uid) =>
          uid ? this.directMessages.watchUnreadCount(uid) : of(0)
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((count) => {
        this.playDmNotificationSoundWhenUnreadIncreases(count);
        this.unreadDirectMessageCount = count;
      });
  }

  get discussionNotificationBadgeLabel(): string {
    return String(this.totalUnreadNotificationCount);
  }

  get totalUnreadNotificationCount(): number {
    return this.unreadDiscussionNotificationCount + this.unreadDirectMessageCount;
  }

  get schoolNavLabel(): string {
    return this.isSchoolAdmin ? 'School Admin Page' : 'School Dashboard';
  }

  setThemeModeLogo() {
    try {
      this.dark = localStorage.getItem('theme') === 'dark';
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
      this.dark = false;
    }
  }

  toggle(
    property:
      | 'beta'
      | 'solutionDropDown'
      | 'guideDropDown'
      | 'showMyPages'
      | 'lab'
      | 'gsl2026'
  ) {
    this[property] = !this[property];
  }
  toggleAside() {
    this.sideBarBig = !this.sideBarBig;
    this.sideBarSmall = !this.sideBarSmall;
    this.toggleAsideEvent.emit();
  }

  logOut() {
    this.auth.logout();
  }
  toggleCompanyDropDown() {
    this.companyDropDown = !this.companyDropDown;
  }

  toggleHamburger() {
    this.displayHamburgerMenu = !this.displayHamburgerMenu;
    this.displayHamburgerMenuClose = !this.displayHamburgerMenuClose;
  }
  toggleHamburgerHome() {
    this.displayHamburgerHomeMenu = !this.displayHamburgerHomeMenu;
    this.displayHamburgerHomeMenuClose = !this.displayHamburgerHomeMenuClose;
  }
  toggleResourcesMenuPhone() {
    this.resourcesMenu = !this.resourcesMenu;
  }

  toggleDropDown() {
    this.showDropDown = !this.showDropDown;
  }

  togglePublicMobileMenu() {
    this.publicMobileMenuOpen = !this.publicMobileMenuOpen;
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

  closePublicMobileMenu() {
    this.publicMobileMenuOpen = false;
  }

  toggleDropDownTheme() {
    this.showThemeDropDown = !this.showThemeDropDown;
  }

  clearSearch() {
    this.searchControl.setValue('');
    this.filteredItems = [];
    this.isSearching = false;
  }

  trackSearchItem(index: number, item: NavbarSearchItem) {
    return `${item.type}:${item.id || index}`;
  }

  private toSolutionSearchItem(solution: Solution): NavbarSearchItem {
    const author = solution.authorName || 'Published solution';

    return {
      type: 'solution',
      id: solution.solutionId || solution.title || '',
      title: solution.title || 'Untitled solution',
      subtitle: `Solution${author ? ` by ${author}` : ''}`,
      initials: this.getInitialsFromText(author || solution.title || 'S'),
      route: ['/solution-view', solution.solutionId],
    };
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

  // lightMode() {
  //   localStorage['theme'] = 'light'; // Save to localStorage
  //   this.applyTheme();
  //   this.dark = false;
  //   // this.showThemeDropDown = !this.showThemeDropDown;
  // }
  // darkModeInitial() {
  //   localStorage['theme'] = 'dark'; // Save to localStorage
  //   // Save to localStorage

  //   this.applyTheme();
  //   this.dark = true;
  // }
  // darkMode() {
  //   localStorage['theme'] = 'dark'; // Save to localStorage
  //   // Save to localStorage

  //   this.applyTheme();
  //   this.dark = true;
  //   // this.showThemeDropDown = !this.showThemeDropDown;
  // }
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

  // systemMode() {
  //   localStorage.removeItem('theme');
  //   this.applyTheme(); // This will now apply the OS preference
  //   this.showThemeDropDown = !this.showThemeDropDown;
  // }
  systemMode() {
    try {
      localStorage.removeItem('theme');
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }
    this.applyTheme();
    this.showThemeDropDown = !this.showThemeDropDown;
  }

  ngOnDestroy(): void {
    this.removeDmSoundUnlockListeners();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupDmNotificationSound(): void {
    if (typeof Audio === 'undefined') return;

    this.dmNotificationAudio = new Audio('assets/sounds/live-chat.mp3');
    this.dmNotificationAudio.preload = 'auto';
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
    this.closePublicMobileMenu();
    this.displayHamburgerHomeMenu = true;
    this.displayHamburgerHomeMenuClose = false;
    this.showLanguageDialog = true;
  }

  closeLanguageDialog(): void {
    this.showLanguageDialog = false;
  }

  selectLanguage(language: string): void {
    this.languageService.use(language);
    this.closeLanguageDialog();
  }

  getLanguageDisplayName(language: string): string {
    return language === 'fr' ? 'Français' : 'English (US)';
  }

  @HostListener('document:keydown.escape')
  closeLanguageDialogOnEscape(): void {
    this.closeLanguageDialog();
    if (this.readerMode) {
      const trigger = this.showDropDown ? this.readerDesktopAccount : this.displayHamburgerHomeMenuClose ? this.readerMobileAccount : undefined;
      this.showDropDown = false;
      this.showThemeDropDown = false;
      this.displayHamburgerHomeMenu = true;
      this.displayHamburgerHomeMenuClose = false;
      trigger?.nativeElement.focus({preventScroll: true});
    }
  }

  @HostListener('document:click', ['$event'])
  dismissReaderMenus(event: MouseEvent): void {
    if (!this.readerMode || this.element.nativeElement.contains(event.target as Node)) return;
    this.showDropDown = false;
    this.showThemeDropDown = false;
    this.displayHamburgerHomeMenu = true;
    this.displayHamburgerHomeMenuClose = false;
  }

  isActiveLanguage(language: string): boolean {
    return this.currentLanguage === language;
  }

  // applyTheme() {
  //   const userTheme = localStorage.getItem('theme'); // 'light', 'dark', or null
  //   console.log('theme ', userTheme);
  //   this.data.setTheme(userTheme);
  //   // Explicitly check for 'light' and 'dark' settings

  //   if (userTheme === 'dark') {
  //     this.dark = true;
  //     document.documentElement.classList.add('dark');
  //   } else if (userTheme === 'light') {
  //     this.dark = false;
  //     document.documentElement.classList.remove('dark');
  //   } else {
  //     // Apply OS preference only if no user preference is set
  //     const osPrefersDark = window.matchMedia(
  //       '(prefers-color-scheme: dark)'
  //     ).matches;
  //     if (osPrefersDark) {
  //       document.documentElement.classList.add('dark');
  //     } else {
  //       document.documentElement.classList.remove('dark');
  //       document.documentElement.classList.add('light');
  //     }
  //   }
  // }

  applyTheme() {
    let userTheme = null;
    try {
      userTheme = localStorage.getItem('theme'); // 'light', 'dark', or null
    } catch (error) {
      console.warn('Access to localStorage denied:', error);
    }

    console.log('theme ', userTheme);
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
