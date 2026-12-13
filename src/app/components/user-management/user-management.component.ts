import { Component, OnInit } from '@angular/core';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import firebase from 'firebase/compat/app';
import { Solution } from 'src/app/models/solution';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { SolutionService } from 'src/app/services/solution.service';
import { TimeService } from 'src/app/services/time.service';
import { solutionOwnerIdentity } from 'src/app/utils/solution-ownership';

type SolutionEditFilterPreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'two_days_ago'
  | 'three_days_ago'
  | 'last_7_days'
  | 'custom'
  | 'untracked';

type UserSolutionStats = {
  started: number;
  submitted: number;
  lastTrackedEditMs: number;
};

type SolutionCurrentStepFilter = 'all' | 'empty' | '1' | '2' | '3' | '4';

type SolutionStepProgressRow = {
  solution: Solution;
  solutionId: string;
  title: string;
  touchedSteps: number[];
  currentStep: number;
  isEmpty: boolean;
  lastActivityMs: number;
  patternKey: string;
  patternLabel: string;
};

type AIInsightsTeamMember = {
  name: string;
  email: string;
  avatarUrl?: string;
};

type AIInsightsBulkCriteria =
  | 'user_selected'
  | 'most_recent'
  | 'second_recent'
  | 'random';
type AIInsightsFallbackCriteria =
  | Exclude<AIInsightsBulkCriteria, 'user_selected'>
  | 'skip';

type AIInsightsBriefLink = {
  label: string;
  url: string;
};

type WeeklyAutomationKey =
  | 'weeklyReminder'
  | 'weeklyActivity'
  | 'aiInsightsBrief';

type WeeklyAutomationStatus =
  | 'idle'
  | 'running'
  | 'success'
  | 'partial'
  | 'failed';

type WeeklyAutomationDay =
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday';

type WeeklyAutomationSchedule = {
  enabled: boolean;
  dayOfWeek: WeeklyAutomationDay;
  time: string;
  recipientEmails: string[];
  subject?: string;
  introHtml?: string;
  criteria?: AIInsightsBulkCriteria;
  fallbackCriteria?: AIInsightsFallbackCriteria;
  includeUnsubscribed?: boolean;
  excludeEmails?: string[];
  videoSummaryUrl?: string;
  additionalLinks?: AIInsightsBriefLink[];
  lastRunAt?: any;
  lastRunStatus?: WeeklyAutomationStatus;
  lastRunSummary?: string;
  lastError?: string;
  lastAttemptKey?: string;
  lastSuccessKey?: string;
  lastJobId?: string;
  lastLogId?: string;
};

type WeeklyEmailAutomationConfig = {
  timezone: string;
  weeklyReminder: WeeklyAutomationSchedule;
  weeklyActivity: WeeklyAutomationSchedule;
  aiInsightsBrief: WeeklyAutomationSchedule;
  updatedAt?: any;
  updatedBy?: {
    uid?: string;
    email?: string;
    name?: string;
  };
};

@Component({
    selector: 'app-user-management',
    templateUrl: './user-management.component.html',
    styleUrl: './user-management.component.css',
    standalone: false
})
export class UserManagementComponent implements OnInit {
  private readonly weeklyEmailAutomationDocPath =
    'admin_settings/weekly_email_automation';
  private readonly fallbackAutomationTimezone = 'America/Los_Angeles';
  private readonly defaultWeeklyReminderSubject =
    'Your weekly Global Solutions Lab progress';
  private readonly defaultWeeklyReminderIntroHtml =
    '<p>Keep the momentum going—here are your in-progress solutions.</p>';
  constructor(
    private activatedRoute: ActivatedRoute,
    public auth: AuthService,
    private solution: SolutionService,
    private time: TimeService,
    private data: DataService,
    private fns: AngularFireFunctions,
    private afs: AngularFirestore,
    private previewSanitizer?: DomSanitizer
  ) {}
  searchTerm: string = '';
  showActionDropDown: boolean = false;
  userDetails: boolean[] = [];
  showSolutions: boolean[] = [];
  userSolutions: Solution[] = [];
  userFinishedSolutions: Solution[] = [];
  userUnfinishedSolutions: Solution[] = [];
  allUsers: User[] = [];
  everySolution: Solution[] = [];
  private userSolutionsByEmail = new Map<string, Solution[]>();
  private userSolutionStatsByEmail = new Map<string, UserSolutionStats>();
  private authLastSignInByUid = new Map<string, string>();
  private authLastSignInByEmail = new Map<string, string>();
  private lastAuthSyncKey = '';
  includeBotsInList = false;
  private readonly solutionStepGroups = [
    { step: 1, label: 'Step 1', subtitle: 'Problem State', keys: ['S1-A', 'S1-B', 'S1-C', 'S1-D'] },
    { step: 2, label: 'Step 2', subtitle: 'Preferred State', keys: ['S2-A', 'S2-B'] },
    { step: 3, label: 'Step 3', subtitle: 'Developing Solution', keys: ['S3-A', 'S3-B', 'S3-C', 'S3-D', 'S3-E'] },
    {
      step: 4,
      label: 'Step 4',
      subtitle: 'Implementation',
      keys: [
        'S4-A',
        'S4-B',
        'S4-C',
        'S4-D',
        'S4-E',
        'S4-F',
        'S4-G',
        'S4-H',
        'S4-I',
        'S4-J',
        'S4-K',
        'S4-L',
        'S4-M',
        'S4-N',
      ],
    },
  ] as const;
  solutionEditFilter: SolutionEditFilterPreset = 'all';
  solutionEditStartDate = '';
  solutionEditEndDate = '';
  solutionStepSearchTerm = '';
  solutionCurrentStepFilter: SolutionCurrentStepFilter = 'all';
  solutionStepTrackerOpen = false;
  readonly solutionEditFilterOptions: Array<{
    key: SolutionEditFilterPreset;
    label: string;
    description: string;
  }> = [
    { key: 'all', label: 'All users', description: 'No solution edit filter' },
    {
      key: 'today',
      label: 'Edited today',
      description: 'Latest tracked edit happened today',
    },
    {
      key: 'yesterday',
      label: 'Yesterday',
      description: 'Latest tracked edit happened yesterday',
    },
    {
      key: 'two_days_ago',
      label: '2 days ago',
      description: 'Latest tracked edit happened exactly two days ago',
    },
    {
      key: 'three_days_ago',
      label: '3 days ago',
      description: 'Latest tracked edit happened exactly three days ago',
    },
    {
      key: 'last_7_days',
      label: 'Last 7 days',
      description: 'Latest tracked edit happened in the last week',
    },
    {
      key: 'custom',
      label: 'Custom range',
      description: 'Filter by a specific date interval',
    },
    {
      key: 'untracked',
      label: 'Untracked',
      description: 'Has solutions, but no tracked edit timestamp',
    },
  ];

  // Unsubscribes state
  unsubscribedRows: Array<{ email: string; reason?: string; updatedAt: Date }> =
    [];
  unsubscribedEmails: string[] = [];
  unsubSet = new Set<string>();

  // ===== AI Insights Email Section =====
  aiInsightsSelectedUserData: { user: User; solutions: Solution[] } | null =
    null;
  aiInsightsSelectedSolution: Solution | null = null;
  aiInsightsSending = false;
  aiInsightsSentTo = '';
  aiInsightsLayoutOnly = false;
  aiInsightsError = '';
  usersWithInProgressSolutions: { user: User; solutions: Solution[] }[] = [];
  aiInsightsMode: 'single' | 'bulk' = 'single';
  aiInsightsBulkCriteria: AIInsightsBulkCriteria = 'user_selected';
  aiInsightsBulkFallbackCriteria: AIInsightsFallbackCriteria = 'most_recent';
  aiInsightsBulkSelections: Array<{
    email: string;
    name: string;
    solution: Solution;
    solutionTitle: string;
    pickSource: 'user_selected' | 'fallback';
  }> = [];
  aiInsightsBulkSending = false;
  aiInsightsBulkSent = false;
  aiInsightsBulkError = '';
  aiInsightsBulkExcludeEmails = ''; // Paste emails to exclude (one per line or comma-separated)
  aiInsightsVideoSummaryUrl = '';
  aiInsightsSavedVideoSummaryUrl = '';
  aiInsightsVideoSummarySaving = false;
  aiInsightsVideoSummaryMessage = '';
  aiInsightsVideoSummaryError = '';
  aiInsightsAdditionalLinks: AIInsightsBriefLink[] = [];
  aiInsightsSavedAdditionalLinks: AIInsightsBriefLink[] = [];
  aiInsightsAdditionalLinksSaving = false;
  aiInsightsAdditionalLinksMessage = '';
  aiInsightsAdditionalLinksError = '';
  readonly aiInsightsAdditionalLinksLimit = 6;
  aiInsightsBulkStats = {
    totalParticipants: 0,
    noSolutions: 0,
    unsubscribed: 0,
    excluded: 0,
    userSelected: 0,
    fallback: 0,
    invalidPreference: 0,
    finalRecipients: 0,
  };
  briefPreviewBusy = false;
  briefPreviewError = '';
  briefVideoPreviewError = '';
  briefPreviewHtml: SafeHtml | string = '';
  briefPreviewVideo: any = null;
  briefPreviewSources: any[] = [];
  briefPreviewQuality: any = null;
  briefPreviewOmittedLinks = 0;

  async previewBriefVideo(): Promise<boolean> {
    if (this.briefPreviewBusy) return false;
    const requestedUrl = this.aiInsightsVideoSummaryUrl;
    this.briefPreviewBusy = true;
    this.briefVideoPreviewError = '';
    this.briefPreviewVideo = null;
    try {
      const result = await firstValueFrom(this.fns.httpsCallable('previewAIInsightsBrief', { timeout: 540000 })({
        mode: 'video', videoSummaryUrl: requestedUrl,
      }));
      if (requestedUrl !== this.aiInsightsVideoSummaryUrl) return false;
      if (result.video?.status !== 'ready') {
        this.briefVideoPreviewError = result.video?.reason || 'Choose a video first.';
        return false;
      }
      this.briefPreviewVideo = result.video;
      return true;
    } catch (error: any) {
      this.briefVideoPreviewError = error.message || 'Unable to preview video.';
      return false;
    }
    finally { this.briefPreviewBusy = false; }
  }

  private resetBriefPreview(): void {
    this.briefPreviewHtml = '';
    this.briefPreviewSources = [];
    this.briefPreviewQuality = null;
    this.briefPreviewError = '';
    this.briefPreviewOmittedLinks = 0;
  }

  async previewAIInsightsBrief(force = false, excludeUrl = '', restoreUrl = ''): Promise<void> {
    const solution = this.aiInsightsSelectedSolution;
    if (!solution) { this.briefPreviewError = 'Select a solution in Single mode to review its sources.'; return; }
    if (this.briefPreviewBusy) return;
    const videoSummaryUrl = this.aiInsightsVideoSummaryUrl;
    if (!this.isValidAIInsightsVideoUrl(videoSummaryUrl)) {
      this.briefPreviewError = 'Enter a valid http or https video link.';
      return;
    }
    this.aiInsightsError = '';
    this.resetBriefPreview();
    this.briefPreviewBusy = true;
    try {
      const result = await firstValueFrom(this.fns.httpsCallable('previewAIInsightsBrief', { timeout: 540000 })({
        solutionId: solution.solutionId, videoSummaryUrl: videoSummaryUrl.trim(),
        additionalLinks: this.aiInsightsSavedAdditionalLinks, force, excludeUrl, restoreUrl,
      }));
      if (this.aiInsightsSelectedSolution?.solutionId !== solution.solutionId ||
          this.aiInsightsVideoSummaryUrl !== videoSummaryUrl) return;
      // The exact email HTML is isolated in a sandbox without scripts, forms or same-origin privileges.
      this.briefPreviewHtml = this.previewSanitizer?.bypassSecurityTrustHtml(result.html) || result.html; this.briefPreviewSources = result.sources || [];
      this.briefPreviewQuality = result.quality;
      this.briefPreviewOmittedLinks = result.omittedAdditionalLinks || 0;
    } catch (error: any) { this.briefPreviewError = error.message || 'Unable to prepare preview.'; }
    finally { this.briefPreviewBusy = false; }
  }

  aiInsightsSendLogs: Array<{
    id: string;
    mode: 'single' | 'bulk';
    subject: string;
    createdBy: string;
    recipients: Array<{ email: string; solutionId: string; solutionTitle: string }>;
    total: number;
    successCount: number;
    failureCount: number;
    failures?: string[];
    sentAt?: any;
    status?: 'processing' | 'completed' | 'completed_with_errors' | 'incomplete' | 'failed' | 'retried';
    unsent?: number;
  }> = [];

  // Searchable dropdown state
  aiInsightsUserSearch = '';
  aiInsightsSolutionSearch = '';
  showAIInsightsUserDropdown = false;
  showAIInsightsSolutionDropdown = false;
  filteredAIInsightsUsers: { user: User; solutions: Solution[] }[] = [];
  filteredAIInsightsSolutions: Solution[] = [];
  showBriefSendLog = false;
  weeklyActivityOpen = false;
  weeklyActivitySending = false;
  weeklyActivitySent = false;
  weeklyActivityError = '';
  weeklyActivitySubject = '';
  weeklyActivityPreviewHtml = '';
  weeklyVideoScriptPrompt = '';
  weeklyVideoScriptPromptCopied = false;
  weeklyVideoScriptPromptError = '';
  private readonly weeklyActivityWindowDays = 7;

  // UI toggle: default = respect unsubscribes (do NOT send to them)
  disregardUnsubs = false;

  // Normalize helper
  private normalizeEmail(e: unknown): string {
    return String(e || '')
      .trim()
      .toLowerCase();
  }

  // Convenience
  isUnsubscribed(email?: string | null): boolean {
    return email ? this.unsubSet.has(this.normalizeEmail(email)) : false;
  }

  private formatDateMDY(ms: number): string {
    return new Date(ms).toLocaleDateString('en-US', {
      month: '2-digit',
      day: '2-digit',
      year: 'numeric',
    });
  }

  private userDirectory = new Map<
    string,
    { name: string; email: string; avatarUrl?: string }
  >();
  private usersByEmail = new Map<string, User>();

  selected = new Set<string>(); // emails
  allSelected = false;
  // ===== State for reminders =====
  reminderOpen = false;
  sending = false;
  targetMode: 'selected' | 'all' = 'selected';

  reminderSubject = 'Your weekly Global Solutions Lab progress';
  reminderIntroHtml =
    '<p>Keep the momentum going—here are your in-progress solutions.</p>';
  weeklyAutomationConfig = this.createDefaultWeeklyAutomationConfig();
  weeklyAutomationSectionOpen = false;
  automationLoading = true;
  automationSaving = false;
  automationSaveError = '';
  automationSaveMessage = '';
  automationReminderSearch = '';
  automationActivityEmailInput = '';
  automationAIInsightsExcludeEmailsDraft = '';
  readonly automationDayOptions: Array<{
    value: WeeklyAutomationDay;
    label: string;
  }> = [
    { value: 'sunday', label: 'Sunday' },
    { value: 'monday', label: 'Monday' },
    { value: 'tuesday', label: 'Tuesday' },
    { value: 'wednesday', label: 'Wednesday' },
    { value: 'thursday', label: 'Thursday' },
    { value: 'friday', label: 'Friday' },
    { value: 'saturday', label: 'Saturday' },
  ];
  readonly automationTimezoneOptions = [
    { value: 'America/Los_Angeles', label: 'Pacific Time' },
    { value: 'America/Denver', label: 'Mountain Time' },
    { value: 'America/Chicago', label: 'Central Time' },
    { value: 'America/New_York', label: 'Eastern Time' },
    { value: 'UTC', label: 'UTC' },
  ];
  readonly aiInsightsCriteriaOptions: Array<{
    value: AIInsightsBulkCriteria;
    label: string;
  }> = [
    { value: 'user_selected', label: 'User-selected solution' },
    { value: 'most_recent', label: 'Most recent solution' },
    { value: 'second_recent', label: 'Second most recent solution' },
    { value: 'random', label: 'Random solution' },
  ];
  readonly aiInsightsFallbackCriteriaOptions: Array<{
    value: AIInsightsFallbackCriteria;
    label: string;
  }> = [
    { value: 'most_recent', label: 'Most recent solution' },
    { value: 'second_recent', label: 'Second most recent solution' },
    { value: 'random', label: 'Random solution' },
    { value: 'skip', label: 'Do not send until a solution is selected' },
  ];

  // component.ts
  solutionTab: ('all' | 'finished' | 'unfinished')[] = [];
  toggleSolutions(email: string, i: number) {
    // Load data first
    this.findSolutionsByEmail(email, i);

    // Toggle ONLY here
    this.showSolutions = this.showSolutions.map(
      (open, idx) => (idx === i ? !open : false) // optional: close others; use just "!open" if you want multiple open
    );

    if (!this.solutionTab[i]) this.solutionTab[i] = 'all';
  }

  setSolutionTab(i: number, tab: 'all' | 'finished' | 'unfinished') {
    this.solutionTab[i] = tab;
  }

  ngOnInit(): void {
    this.auth.getALlUsers().subscribe((data) => {
      // Filter out invalid/empty users (no email or empty email)
      const validUsers = data.filter((user) => {
        const email = (user.email || '').trim();
        return email.length > 0; // Only include users with a valid email
      });

      this.allUsers = validUsers.sort((a, b) => {
        const dateA = this.data.parseDateMMDDYYYY(a.dateJoined!);
        const dateB = this.data.parseDateMMDDYYYY(b.dateJoined!);
        return dateB - dateA; // descending
      });

      void this.loadAuthLastSignIns();

      // Build directory: email -> {name,email}
      this.userDirectory.clear();
      this.usersByEmail.clear();
      for (const u of this.allUsers) {
        const email = (u.email || '').trim().toLowerCase();
        if (!email) continue;
        const first = (u.firstName || '').trim();
        const last = (u.lastName || '').trim();
        const fullName =
          first || last
            ? `${first} ${last}`.trim()
            : (u.firstName || '').trim();
        const avatarUrl = (u.profilePicture?.downloadURL || '').trim();
        this.userDirectory.set(email, {
          name: fullName || email,
          email,
          avatarUrl: avatarUrl || undefined,
        });
        this.usersByEmail.set(email, u);
      }
      this.userDetails = Array.from(
        { length: this.allUsers.length },
        () => false
      );
      this.showSolutions = Array.from(
        { length: this.allUsers.length },
        () => false
      );

      // fetch solutions
      this.solution.getAllSolutionsFromAllAccounts().subscribe((solutions) => {
        this.everySolution = solutions;
        this.rebuildUserSolutionIndexes();
        this.computeUsersWithInProgressSolutions();
      });
    });

    this.subscribeUnsubscribes();
    this.subscribeAIInsightsLogs();
    this.subscribeWeeklyEmailAutomation();
  }

  private createDefaultWeeklyAutomationConfig(): WeeklyEmailAutomationConfig {
    return {
      timezone: this.detectBrowserTimezone(),
      weeklyReminder: {
        enabled: false,
        dayOfWeek: 'monday',
        time: '09:00',
        recipientEmails: [],
        subject: this.defaultWeeklyReminderSubject,
        introHtml: this.defaultWeeklyReminderIntroHtml,
        lastRunStatus: 'idle',
        lastRunSummary: '',
        lastError: '',
      },
      weeklyActivity: {
        enabled: false,
        dayOfWeek: 'monday',
        time: '09:00',
        recipientEmails: [],
        lastRunStatus: 'idle',
        lastRunSummary: '',
        lastError: '',
      },
      aiInsightsBrief: {
        enabled: false,
        dayOfWeek: 'saturday',
        time: '09:00',
        recipientEmails: [],
        criteria: 'user_selected',
        fallbackCriteria: 'most_recent',
        includeUnsubscribed: false,
        excludeEmails: [],
        videoSummaryUrl: '',
        additionalLinks: [],
        lastRunStatus: 'idle',
        lastRunSummary: '',
        lastError: '',
      },
    };
  }

  private detectBrowserTimezone(): string {
    return (
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      this.fallbackAutomationTimezone
    );
  }

  private isValidAutomationDay(value: unknown): value is WeeklyAutomationDay {
    return this.automationDayOptions.some((option) => option.value === value);
  }

  private normalizeAutomationTime(value: unknown, fallback = '09:00'): string {
    const time = String(value || '').trim();
    return /^\d{2}:\d{2}$/.test(time) ? time : fallback;
  }

  private normalizeAutomationRecipients(input: unknown): string[] {
    const deduped = new Set<string>();
    if (!Array.isArray(input)) return [];

    for (const raw of input) {
      const email = this.normalizeEmail(raw);
      if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        deduped.add(email);
      }
    }

    return Array.from(deduped).sort((a, b) => a.localeCompare(b));
  }

  private normalizeAIInsightsCriteria(value: unknown): AIInsightsBulkCriteria {
    return this.aiInsightsCriteriaOptions.some((option) => option.value === value)
      ? (value as AIInsightsBulkCriteria)
      : 'user_selected';
  }

  private normalizeAIInsightsFallbackCriteria(
    value: unknown
  ): AIInsightsFallbackCriteria {
    return this.aiInsightsFallbackCriteriaOptions.some(
      (option) => option.value === value
    )
      ? (value as AIInsightsFallbackCriteria)
      : 'most_recent';
  }

  private normalizeAutomationEmailList(input: unknown): string[] {
    const raw = Array.isArray(input)
      ? input
      : String(input || '').split(/[\n,;\s]+/);
    return this.normalizeAutomationRecipients(raw);
  }

  private normalizeAIInsightsVideoUrl(value: unknown): string {
    const raw = String(value || '').trim();
    if (!raw) return '';

    try {
      const parsed = new URL(raw);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
          (parsed.port && !['80', '443'].includes(parsed.port))) return '';
      return parsed.toString();
    } catch {
      return '';
    }
  }

  isValidAIInsightsVideoUrl(value: unknown): boolean {
    const raw = String(value || '').trim();
    return !raw || Boolean(this.normalizeAIInsightsVideoUrl(raw));
  }

  private normalizeAIInsightsAdditionalLinks(
    input: unknown
  ): AIInsightsBriefLink[] {
    if (!Array.isArray(input)) return [];

    const links: AIInsightsBriefLink[] = [];
    const seenUrls = new Set<string>();
    for (const item of input.slice(0, this.aiInsightsAdditionalLinksLimit)) {
      const label = String(item?.label || '').trim().slice(0, 100);
      const url = this.normalizeAIInsightsVideoUrl(item?.url);
      if (!label || !url || seenUrls.has(url)) continue;
      seenUrls.add(url);
      links.push({ label, url });
    }
    return links;
  }

  private comparableAIInsightsAdditionalLinks(
    input: unknown
  ): AIInsightsBriefLink[] {
    if (!Array.isArray(input)) return [];
    return input.map((item) => ({
      label: String(item?.label || '').trim(),
      url: String(item?.url || '').trim(),
    }));
  }

  aiInsightsAdditionalLinksValidationError(): string {
    if (this.aiInsightsAdditionalLinks.length > this.aiInsightsAdditionalLinksLimit) {
      return `Add no more than ${this.aiInsightsAdditionalLinksLimit} links.`;
    }

    const nonEmptyRows = this.aiInsightsAdditionalLinks.filter(
      (link) => String(link.label || '').trim() || String(link.url || '').trim()
    );
    for (const link of nonEmptyRows) {
      if (!String(link.label || '').trim()) return 'Each link needs a label.';
      if (!String(link.url || '').trim()) return 'Each link needs a URL.';
      if (!this.normalizeAIInsightsVideoUrl(link.url)) {
        return 'Each link URL must begin with http or https.';
      }
    }

    const normalizedUrls = nonEmptyRows.map((link) =>
      this.normalizeAIInsightsVideoUrl(link.url)
    );
    if (new Set(normalizedUrls).size !== normalizedUrls.length) {
      return 'Remove duplicate link URLs before saving.';
    }

    return '';
  }

  hasUnsavedAIInsightsAdditionalLinks(): boolean {
    return (
      JSON.stringify(
        this.comparableAIInsightsAdditionalLinks(this.aiInsightsAdditionalLinks)
      ) !== JSON.stringify(this.aiInsightsSavedAdditionalLinks)
    );
  }

  addAIInsightsAdditionalLink(): void {
    if (this.aiInsightsAdditionalLinks.length >= this.aiInsightsAdditionalLinksLimit) {
      return;
    }
    this.aiInsightsAdditionalLinks = [
      ...this.aiInsightsAdditionalLinks,
      { label: '', url: '' },
    ];
    this.clearAIInsightsAdditionalLinksStatus();
  }

  removeAIInsightsAdditionalLink(index: number): void {
    this.aiInsightsAdditionalLinks = this.aiInsightsAdditionalLinks.filter(
      (_link, linkIndex) => linkIndex !== index
    );
    this.clearAIInsightsAdditionalLinksStatus();
  }

  clearAIInsightsAdditionalLinksStatus(): void {
    this.aiInsightsAdditionalLinksMessage = '';
    this.aiInsightsAdditionalLinksError = '';
  }

  async saveAIInsightsAdditionalLinks(): Promise<void> {
    if (this.aiInsightsAdditionalLinksSaving) return;
    const validationError = this.aiInsightsAdditionalLinksValidationError();
    if (validationError) {
      this.aiInsightsAdditionalLinksError = validationError;
      return;
    }
    await this.persistAIInsightsAdditionalLinks(
      this.normalizeAIInsightsAdditionalLinks(this.aiInsightsAdditionalLinks)
    );
  }

  async clearAIInsightsAdditionalLinks(): Promise<void> {
    if (this.aiInsightsAdditionalLinksSaving) return;
    this.aiInsightsAdditionalLinks = [];
    await this.persistAIInsightsAdditionalLinks([]);
  }

  private async persistAIInsightsAdditionalLinks(
    additionalLinks: AIInsightsBriefLink[]
  ): Promise<void> {
    this.aiInsightsAdditionalLinksSaving = true;
    this.clearAIInsightsAdditionalLinksStatus();

    try {
      const aiInsightsBrief = {
        ...this.weeklyAutomationConfig.aiInsightsBrief,
        additionalLinks,
      };
      const authorName = `${this.auth.currentUser?.firstName || ''} ${
        this.auth.currentUser?.lastName || ''
      }`.trim();
      const payload = this.stripUndefinedDeep({
        aiInsightsBrief,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: {
          uid: this.auth.currentUser?.uid || '',
          email: this.normalizeEmail(this.auth.currentUser?.email),
          name: authorName || this.normalizeEmail(this.auth.currentUser?.email),
        },
      });

      await this.afs
        .doc(this.weeklyEmailAutomationDocPath)
        .set(payload, { merge: true });

      this.weeklyAutomationConfig = {
        ...this.weeklyAutomationConfig,
        aiInsightsBrief,
      };
      this.aiInsightsAdditionalLinks = additionalLinks.map((link) => ({
        ...link,
      }));
      this.resetBriefPreview();
      this.aiInsightsSavedAdditionalLinks = additionalLinks.map((link) => ({
        ...link,
      }));
      this.aiInsightsAdditionalLinksMessage = additionalLinks.length
        ? `${additionalLinks.length} additional link${additionalLinks.length === 1 ? '' : 's'} saved for weekly intelligence briefs.`
        : 'Additional links cleared. Future briefs will not include them.';
    } catch (error) {
      console.error('Unable to save intelligence brief links', error);
      this.aiInsightsAdditionalLinksError =
        'Unable to save the additional links right now.';
    } finally {
      this.aiInsightsAdditionalLinksSaving = false;
    }
  }

  hasUnsavedAIInsightsVideoUrl(): boolean {
    return (
      String(this.aiInsightsVideoSummaryUrl || '').trim() !==
      this.aiInsightsSavedVideoSummaryUrl
    );
  }

  clearAIInsightsVideoSummaryStatus(): void {
    this.briefPreviewVideo = null;
    this.briefVideoPreviewError = '';
    this.resetBriefPreview();
    this.aiInsightsVideoSummaryMessage = '';
    this.aiInsightsVideoSummaryError = '';
  }

  async saveAIInsightsVideoSummaryUrl(): Promise<void> {
    if (this.aiInsightsVideoSummarySaving) return;

    const raw = String(this.aiInsightsVideoSummaryUrl || '').trim();
    const normalized = this.normalizeAIInsightsVideoUrl(raw);
    if (raw && !normalized) {
      this.aiInsightsVideoSummaryError =
        'Enter a valid http or https video summary link.';
      return;
    }

    if (normalized && !(await this.previewBriefVideo())) return;
    await this.persistAIInsightsVideoSummaryUrl(normalized);
  }

  async clearAIInsightsVideoSummaryUrl(): Promise<void> {
    if (this.aiInsightsVideoSummarySaving) return;
    this.aiInsightsVideoSummaryUrl = '';
    this.clearAIInsightsVideoSummaryStatus();
    await this.persistAIInsightsVideoSummaryUrl('');
  }

  private async persistAIInsightsVideoSummaryUrl(
    videoSummaryUrl: string
  ): Promise<void> {
    this.aiInsightsVideoSummarySaving = true;
    this.aiInsightsVideoSummaryMessage = '';
    this.aiInsightsVideoSummaryError = '';

    try {
      const aiInsightsBrief = {
        ...this.weeklyAutomationConfig.aiInsightsBrief,
        videoSummaryUrl,
      };
      const authorName = `${this.auth.currentUser?.firstName || ''} ${
        this.auth.currentUser?.lastName || ''
      }`.trim();
      const payload = this.stripUndefinedDeep({
        aiInsightsBrief,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: {
          uid: this.auth.currentUser?.uid || '',
          email: this.normalizeEmail(this.auth.currentUser?.email),
          name: authorName || this.normalizeEmail(this.auth.currentUser?.email),
        },
      });

      await this.afs
        .doc(this.weeklyEmailAutomationDocPath)
        .set(payload, { merge: true });

      this.weeklyAutomationConfig = {
        ...this.weeklyAutomationConfig,
        aiInsightsBrief,
      };
      this.aiInsightsVideoSummaryUrl = videoSummaryUrl;
      this.aiInsightsSavedVideoSummaryUrl = videoSummaryUrl;
      this.aiInsightsVideoSummaryMessage = videoSummaryUrl
        ? 'Video summary link saved for weekly intelligence briefs.'
        : 'Video summary link cleared. Future briefs will not include a video.';
    } catch (error) {
      console.error('Unable to save weekly video summary link', error);
      this.aiInsightsVideoSummaryError =
        'Unable to save the video summary link right now.';
    } finally {
      this.aiInsightsVideoSummarySaving = false;
    }
  }

  private normalizeAutomationSchedule(
    raw: any,
    defaults: WeeklyAutomationSchedule
  ): WeeklyAutomationSchedule {
    return {
      ...defaults,
      ...(raw || {}),
      enabled: Boolean(raw?.enabled),
      dayOfWeek: this.isValidAutomationDay(raw?.dayOfWeek)
        ? raw.dayOfWeek
        : defaults.dayOfWeek,
      time: this.normalizeAutomationTime(raw?.time, defaults.time),
      recipientEmails: this.normalizeAutomationRecipients(raw?.recipientEmails),
      subject:
        typeof raw?.subject === 'string'
          ? raw.subject
          : defaults.subject,
      introHtml:
        typeof raw?.introHtml === 'string'
          ? raw.introHtml
          : defaults.introHtml,
      criteria: defaults.criteria
        ? this.normalizeAIInsightsCriteria(raw?.criteria)
        : undefined,
      fallbackCriteria: defaults.fallbackCriteria
        ? this.normalizeAIInsightsFallbackCriteria(raw?.fallbackCriteria)
        : undefined,
      includeUnsubscribed:
        defaults.includeUnsubscribed !== undefined
          ? Boolean(raw?.includeUnsubscribed)
          : undefined,
      excludeEmails: defaults.excludeEmails
        ? this.normalizeAutomationEmailList(raw?.excludeEmails)
        : undefined,
      videoSummaryUrl:
        defaults.videoSummaryUrl !== undefined
          ? this.normalizeAIInsightsVideoUrl(raw?.videoSummaryUrl)
          : undefined,
      additionalLinks:
        defaults.additionalLinks !== undefined
          ? this.normalizeAIInsightsAdditionalLinks(raw?.additionalLinks)
          : undefined,
      lastRunStatus:
        raw?.lastRunStatus === 'running' ||
        raw?.lastRunStatus === 'success' ||
        raw?.lastRunStatus === 'partial' ||
        raw?.lastRunStatus === 'failed'
          ? raw.lastRunStatus
          : defaults.lastRunStatus,
      lastRunSummary:
        typeof raw?.lastRunSummary === 'string'
          ? raw.lastRunSummary
          : defaults.lastRunSummary,
      lastError:
        typeof raw?.lastError === 'string' ? raw.lastError : defaults.lastError,
      lastAttemptKey:
        typeof raw?.lastAttemptKey === 'string' ? raw.lastAttemptKey : '',
      lastSuccessKey:
        typeof raw?.lastSuccessKey === 'string' ? raw.lastSuccessKey : '',
      lastJobId: typeof raw?.lastJobId === 'string' ? raw.lastJobId : '',
      lastLogId: typeof raw?.lastLogId === 'string' ? raw.lastLogId : '',
    };
  }

  private normalizeWeeklyAutomationConfig(
    raw: any
  ): WeeklyEmailAutomationConfig {
    const defaults = this.createDefaultWeeklyAutomationConfig();
    return {
      timezone:
        typeof raw?.timezone === 'string' && raw.timezone.trim()
          ? raw.timezone.trim()
          : defaults.timezone,
      weeklyReminder: this.normalizeAutomationSchedule(
        raw?.weeklyReminder,
        defaults.weeklyReminder
      ),
      weeklyActivity: this.normalizeAutomationSchedule(
        raw?.weeklyActivity,
        defaults.weeklyActivity
      ),
      aiInsightsBrief: this.normalizeAutomationSchedule(
        raw?.aiInsightsBrief,
        defaults.aiInsightsBrief
      ),
      updatedAt: raw?.updatedAt,
      updatedBy: raw?.updatedBy || undefined,
    };
  }

  private subscribeWeeklyEmailAutomation(): void {
    this.afs
      .doc<WeeklyEmailAutomationConfig>(this.weeklyEmailAutomationDocPath)
      .valueChanges()
      .subscribe({
        next: (config) => {
          this.weeklyAutomationConfig =
            this.normalizeWeeklyAutomationConfig(config);
          this.automationAIInsightsExcludeEmailsDraft = (
            this.weeklyAutomationConfig.aiInsightsBrief.excludeEmails || []
          ).join('\n');
          const hasVideoDraft = this.hasUnsavedAIInsightsVideoUrl();
          this.aiInsightsSavedVideoSummaryUrl =
            this.weeklyAutomationConfig.aiInsightsBrief.videoSummaryUrl || '';
          if (!hasVideoDraft && this.aiInsightsVideoSummaryUrl !== this.aiInsightsSavedVideoSummaryUrl) {
            this.aiInsightsVideoSummaryUrl = this.aiInsightsSavedVideoSummaryUrl;
            this.clearAIInsightsVideoSummaryStatus();
          }
          this.aiInsightsSavedAdditionalLinks = (
            this.weeklyAutomationConfig.aiInsightsBrief.additionalLinks || []
          ).map((link) => ({ ...link }));
          this.aiInsightsAdditionalLinks = this.aiInsightsSavedAdditionalLinks.map(
            (link) => ({ ...link })
          );
          this.automationLoading = false;
        },
        error: (error) => {
          console.error('Unable to load weekly automation config', error);
          this.automationLoading = false;
          this.automationSaveError =
            'Unable to load saved automation settings.';
        },
      });
  }

  private clearAutomationMessages(): void {
    this.automationSaveError = '';
    this.automationSaveMessage = '';
  }

  private stripUndefinedDeep<T>(value: T): T {
    if (Array.isArray(value)) {
      return value
        .map((item) => this.stripUndefinedDeep(item))
        .filter((item) => item !== undefined) as T;
    }

    if (value && typeof value === 'object') {
      const cleanedEntries = Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .map(([key, entryValue]) => [key, this.stripUndefinedDeep(entryValue)]);

      return Object.fromEntries(cleanedEntries) as T;
    }

    return value;
  }

  private updateAutomationSchedule(
    key: WeeklyAutomationKey,
    updater: (schedule: WeeklyAutomationSchedule) => WeeklyAutomationSchedule
  ): void {
    this.clearAutomationMessages();
    this.weeklyAutomationConfig = {
      ...this.weeklyAutomationConfig,
      [key]: updater(this.weeklyAutomationConfig[key]),
    };
  }

  private validateWeeklyAutomationConfig(): string {
    const reminder = this.weeklyAutomationConfig.weeklyReminder;
    const activity = this.weeklyAutomationConfig.weeklyActivity;
    const intelligenceBrief = this.weeklyAutomationConfig.aiInsightsBrief;

    if (!this.weeklyAutomationConfig.timezone.trim()) {
      return 'Select a timezone for the automation schedule.';
    }

    if (reminder.enabled && reminder.recipientEmails.length === 0) {
      return 'Weekly reminder automation needs at least one Global Solutions Lab recipient.';
    }

    if (activity.enabled && activity.recipientEmails.length === 0) {
      return 'Weekly activity automation needs at least one admin recipient email.';
    }

    if (
      reminder.enabled &&
      (!reminder.subject || !String(reminder.subject).trim())
    ) {
      return 'Weekly reminder automation needs a subject line.';
    }

    if (
      reminder.enabled &&
      (!reminder.introHtml || !String(reminder.introHtml).trim())
    ) {
      return 'Weekly reminder automation needs intro content.';
    }

    if (
      intelligenceBrief.videoSummaryUrl &&
      !this.isValidAIInsightsVideoUrl(intelligenceBrief.videoSummaryUrl)
    ) {
      return 'Enter a valid http or https video summary link for the intelligence brief.';
    }

    if (this.aiInsightsAdditionalLinksValidationError()) {
      return this.aiInsightsAdditionalLinksValidationError();
    }

    if (this.hasUnsavedAIInsightsAdditionalLinks()) {
      return 'Save or clear the additional intelligence brief links before saving automation settings.';
    }

    return '';
  }

  async saveWeeklyAutomationConfig(): Promise<void> {
    if (this.automationSaving) return;

    this.clearAutomationMessages();
    const validationError = this.validateWeeklyAutomationConfig();
    if (validationError) {
      this.automationSaveError = validationError;
      return;
    }

    this.automationSaving = true;

    try {
      const normalized = this.normalizeWeeklyAutomationConfig(
        this.weeklyAutomationConfig
      );
      const authorName = `${this.auth.currentUser?.firstName || ''} ${
        this.auth.currentUser?.lastName || ''
      }`.trim();
      const payload = this.stripUndefinedDeep({
        ...normalized,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: {
          uid: this.auth.currentUser?.uid || '',
          email: this.normalizeEmail(this.auth.currentUser?.email),
          name: authorName || this.normalizeEmail(this.auth.currentUser?.email),
        },
      });

      await this.afs
        .doc(this.weeklyEmailAutomationDocPath)
        .set(payload, { merge: true });

      this.weeklyAutomationConfig = normalized;
      this.automationSaveMessage = 'Weekly automation settings saved.';
    } catch (error) {
      console.error('Unable to save weekly automation config', error);
      this.automationSaveError =
        'Unable to save weekly automation settings right now.';
    } finally {
      this.automationSaving = false;
    }
  }

  get filteredAutomationReminderCandidates(): User[] {
    const search = this.automationReminderSearch.trim().toLowerCase();
    if (!search) return [];

    const existing = new Set(
      this.weeklyAutomationConfig.weeklyReminder.recipientEmails
    );

    return this.usersByBotMode
      .filter((user) => {
        const email = this.normalizeEmail(user.email);
        if (!email || existing.has(email)) return false;

        const first = (user.firstName || '').toLowerCase();
        const last = (user.lastName || '').toLowerCase();
        const fullName = `${first} ${last}`.trim();

        return (
          email.includes(search) ||
          first.includes(search) ||
          last.includes(search) ||
          fullName.includes(search)
        );
      })
      .slice(0, 8);
  }

  addReminderAutomationRecipient(email: string): void {
    const normalized = this.normalizeEmail(email);
    if (!normalized) return;

    const existsInUsers = this.allUsers.some(
      (user) => this.normalizeEmail(user.email) === normalized
    );
    if (!existsInUsers) {
      this.automationSaveError =
        'Weekly reminder recipients must already exist as Global Solutions Lab users.';
      return;
    }

    this.updateAutomationSchedule('weeklyReminder', (schedule) => ({
      ...schedule,
      recipientEmails: this.normalizeAutomationRecipients([
        ...schedule.recipientEmails,
        normalized,
      ]),
    }));
    this.automationReminderSearch = '';
  }

  addSelectedUsersToReminderAutomation(): void {
    if (!this.selectedRecipientEmails.length) return;

    this.updateAutomationSchedule('weeklyReminder', (schedule) => ({
      ...schedule,
      recipientEmails: this.normalizeAutomationRecipients([
        ...schedule.recipientEmails,
        ...this.selectedRecipientEmails,
      ]),
    }));
  }

  addActivityAutomationRecipient(): void {
    const normalized = this.normalizeEmail(this.automationActivityEmailInput);
    if (!normalized) return;

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
      this.automationSaveError = 'Enter a valid admin email address.';
      return;
    }

    this.updateAutomationSchedule('weeklyActivity', (schedule) => ({
      ...schedule,
      recipientEmails: this.normalizeAutomationRecipients([
        ...schedule.recipientEmails,
        normalized,
      ]),
    }));
    this.automationActivityEmailInput = '';
  }

  addSelectedUsersToActivityAutomation(): void {
    if (!this.selectedRecipientEmails.length) return;

    this.updateAutomationSchedule('weeklyActivity', (schedule) => ({
      ...schedule,
      recipientEmails: this.normalizeAutomationRecipients([
        ...schedule.recipientEmails,
        ...this.selectedRecipientEmails,
      ]),
    }));
  }

  automationAIInsightsExcludeEmailsText(): string {
    return this.automationAIInsightsExcludeEmailsDraft;
  }

  setAutomationAIInsightsExcludeEmails(value: string): void {
    this.automationAIInsightsExcludeEmailsDraft = value;
    this.updateAutomationSchedule('aiInsightsBrief', (schedule) => ({
      ...schedule,
      excludeEmails: this.normalizeAutomationEmailList(value),
    }));
  }

  previewAIInsightsAutomationRecipients(): void {
    const schedule = this.weeklyAutomationConfig.aiInsightsBrief;
    this.aiInsightsMode = 'bulk';
    this.aiInsightsBulkCriteria = schedule.criteria || 'user_selected';
    this.aiInsightsBulkFallbackCriteria =
      schedule.fallbackCriteria || 'most_recent';
    this.aiInsightsBulkExcludeEmails = (schedule.excludeEmails || []).join('\n');
    this.aiInsightsVideoSummaryUrl = schedule.videoSummaryUrl || '';
    this.aiInsightsSavedVideoSummaryUrl = schedule.videoSummaryUrl || '';
    this.aiInsightsSavedAdditionalLinks = (schedule.additionalLinks || []).map(
      (link) => ({ ...link })
    );
    this.aiInsightsAdditionalLinks = this.aiInsightsSavedAdditionalLinks.map(
      (link) => ({ ...link })
    );
    this.buildBulkAIInsightsList();
    this.weeklyAutomationSectionOpen = true;
    this.automationSaveMessage =
      'Preview generated below in the manual bulk intelligence brief list.';
    this.automationSaveError = '';
  }

  removeAutomationRecipient(key: WeeklyAutomationKey, email: string): void {
    const normalized = this.normalizeEmail(email);
    this.updateAutomationSchedule(key, (schedule) => ({
      ...schedule,
      recipientEmails: schedule.recipientEmails.filter(
        (recipient) => recipient !== normalized
      ),
    }));
  }

  automationRecipientDisplayName(email: string): string {
    const normalized = this.normalizeEmail(email);
    const user = this.usersByEmail.get(normalized);
    const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
    return fullName || this.userDirectory.get(normalized)?.name || normalized;
  }

  automationScheduleSummary(schedule: WeeklyAutomationSchedule): string {
    const dayLabel =
      this.automationDayOptions.find((option) => option.value === schedule.dayOfWeek)
        ?.label || 'Monday';
    return `Every ${dayLabel} at ${this.formatAutomationTime(
      schedule.time
    )} (${this.weeklyAutomationConfig.timezone})`;
  }

  private formatAutomationTime(value: string): string {
    const [hoursRaw, minutesRaw] = value.split(':');
    const hours = Number(hoursRaw);
    const minutes = Number(minutesRaw);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;

    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  automationLastRunText(key: WeeklyAutomationKey): string {
    const schedule = this.weeklyAutomationConfig[key];
    const runAtMs = this.parseUserDateToMs(schedule.lastRunAt);
    const status =
      schedule.lastRunStatus && schedule.lastRunStatus !== 'idle'
        ? ` (${schedule.lastRunStatus})`
        : '';

    if (runAtMs) {
      return `Last run ${this.formatDateTime(runAtMs)}${status}`;
    }

    if (schedule.lastError) {
      return `Last run failed${status}`;
    }

    return 'No automated sends yet.';
  }

  // A simple computed property that filters users by the search term.
  get filteredUsers(): User[] {
    const baseUsers = this.reportingUsers;
    if (!this.searchTerm.trim()) {
      return baseUsers;
    }
    const lowerTerm = this.searchTerm.toLowerCase();
    return baseUsers.filter((user) => {
      const first = user.firstName?.toLowerCase() || '';
      const last = user.lastName?.toLowerCase() || '';
      const email = user.email?.toLowerCase() || '';
      return (
        first.includes(lowerTerm) ||
        last.includes(lowerTerm) ||
        email.includes(lowerTerm)
      );
    });
  }

  get reportingUsers(): User[] {
    return this.usersByBotMode;
  }

  get usersByBotMode(): User[] {
    if (this.includeBotsInList) return this.allUsers;
    return this.allUsers.filter((user) => !this.isLikelyBot(user));
  }

  get botUsersCount(): number {
    return this.allUsers.filter((user) => this.isLikelyBot(user)).length;
  }

  onIncludeBotsChange(includeBots: boolean) {
    this.includeBotsInList = includeBots;
    this.selected = new Set(
      Array.from(this.selected).filter((email) =>
        this.usersByBotMode.some((u) => this.normalizeEmail(u.email) === email)
      )
    );
    this.allSelected =
      this.filteredUsers.length > 0 &&
      this.filteredUsers.every(
        (u) => u.email && this.selected.has(this.normalizeEmail(u.email))
      );
  }

  private hasGoal(user: User): boolean {
    return Boolean((user.goal || '').trim());
  }

  private isRandomLookingNameToken(token: string): boolean {
    const clean = (token || '').replace(/[^a-zA-Z]/g, '');
    if (clean.length < 14) return false;

    const upperCount = (clean.match(/[A-Z]/g) || []).length;
    const lowerCount = (clean.match(/[a-z]/g) || []).length;
    if (upperCount < 3 || lowerCount < 6) return false;

    const upperRatio = upperCount / clean.length;
    const caseTransitions = clean
      .slice(1)
      .split('')
      .reduce((count, char, index) => {
        const prev = clean[index];
        const changedCase =
          (/[A-Z]/.test(prev) && /[a-z]/.test(char)) ||
          (/[a-z]/.test(prev) && /[A-Z]/.test(char));
        return count + (changedCase ? 1 : 0);
      }, 0);

    const hasGeneratedCaseMix =
      clean.length >= 18 &&
      upperRatio > 0.18 &&
      upperRatio < 0.82 &&
      caseTransitions >= 4;

    const hasDenseMixedCase =
      upperRatio > 0.25 && upperRatio < 0.75 && caseTransitions >= 3;

    return hasGeneratedCaseMix || hasDenseMixedCase;
  }

  private hasSuspiciousNameFormat(user: User): boolean {
    const first = (user.firstName || '').trim();
    const last = (user.lastName || '').trim();
    const firstRandom = this.isRandomLookingNameToken(first);
    const lastRandom = this.isRandomLookingNameToken(last);
    if (firstRandom && lastRandom) return true;

    const combinedLength = `${first}${last}`.replace(/[^a-zA-Z]/g, '').length;
    return combinedLength >= 24 && (firstRandom || lastRandom);
  }

  private hasNoActivity(user: User): boolean {
    return (
      this.asNum(user.tempSolutionstarted) === 0 &&
      this.asNum(user.tempSolutionSubmitted) === 0
    );
  }

  private hasSolutionActivity(user: User): boolean {
    const email = this.normalizeEmail(user.email);
    return (
      !this.hasNoActivity(user) ||
      (email.length > 0 &&
        (this.userSolutionsByEmail.get(email)?.length || 0) > 0)
    );
  }

  /**
   * A paid school checkout creates a lightweight Auth/Firestore profile before
   * Stripe checkout is completed. Abandoned or automated checkouts therefore
   * look like school admins even though they never became users of the product.
   *
   * Keep this lifecycle check deliberately conservative: a verified email, a
   * completed school link, a stated goal, or any solution activity is enough to
   * keep the account in reporting.
   */
  private isUnconfirmedCheckoutProfile(user: User): boolean {
    const status = (user.status || '').trim().toLowerCase();
    if (status !== 'pendingpayment') return false;

    return (
      !(user.schoolId || '').trim() &&
      user.verified !== true &&
      !this.hasGoal(user) &&
      !this.hasSolutionActivity(user)
    );
  }

  private isAdminUser(user: User): boolean {
    const role = (user.role || '').trim().toLowerCase();
    const adminFlag = (user.admin || '').trim().toLowerCase();
    return (
      adminFlag === 'true' || role === 'admin' || role === 'schooladmin'
    );
  }

  isLikelyBot(user: User): boolean {
    // Positive evidence wins over name heuristics. This prevents uncommon or
    // international names from being hidden after the person verifies or uses
    // the product.
    if (user.verified === true) return false;
    if (this.hasGoal(user)) return false;
    if (this.hasSolutionActivity(user)) return false;

    if (this.hasSuspiciousNameFormat(user)) {
      return true;
    }

    // This must run before the admin-role allowlist. Checkout creates a
    // provisional `schoolAdmin` record before payment, which was allowing the
    // latest bot batch to bypass the old name-only rule.
    if (this.isUnconfirmedCheckoutProfile(user)) return true;

    if (this.isAdminUser(user)) return false;

    return false;
  }

  toggleUserDetails(index: number) {
    this.userDetails[index] = !this.userDetails[index];
  }
  public findSolutionsByEmail(email: string, index: number) {
    const normalizedEmail = email.trim().toLowerCase();
    this.userSolutions = [
      ...(this.userSolutionsByEmail.get(normalizedEmail) ?? []),
    ];
    this.userFinishedSolutions = this.userSolutions.filter(
      (solution) => solution.finished === 'true'
    );
    this.userUnfinishedSolutions = this.userSolutions.filter(
      (solution) => solution.finished !== 'true'
    );

    // ❌ remove this — it caused double toggle
    // this.toggleShowSolution(index);
  }

  toggleActionDropDown() {
    this.showActionDropDown = !this.showActionDropDown;
  }
  downloadCSV(): void {
    // Define the headers for the CSV file
    const headers = [
      'First Name',
      'Last Name',
      'Email',
      'Date Joined',
      'Last Active',
      'Last Solution Edit',
      'Solution Edit Tracking',
      'Goal',
      'Location',
      'Solutions Started',
      'Solutions Submitted',
    ];

    // Map the same user source as the dashboard total so exported totals match.
    const rows = this.reportingUsers.map((user) => [
      user.firstName,
      user.lastName,
      user.email,
      user.dateJoined,
      this.lastActiveDisplay(user),
      this.lastSolutionEditDisplay(user),
      this.lastSolutionEditSubtext(user),
      user.goal,
      user.location,
      user.tempSolutionstarted || '0', // Default to '0' if undefined
      user.tempSolutionSubmitted || '0', // Default to '0' if undefined
    ]);

    const escapeCsvValue = (value: unknown): string => {
      const text = String(value ?? '');
      return /[",\n\r]/.test(text)
        ? `"${text.replace(/"/g, '""')}"`
        : text;
    };

    // Combine headers and rows into CSV format
    const csvContent = [
      headers.map(escapeCsvValue).join(','),
      ...rows.map((row) => row.map(escapeCsvValue).join(',')),
    ].join('\n');

    // Create a Blob for the CSV content
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

    // Create a temporary link element to trigger the download
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'user_details.csv');
    link.style.visibility = 'hidden';

    // Append the link, trigger click, and clean up
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
  asNum(v: unknown): number {
    if (typeof v === 'number') return v;
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  finishedCount(u: any): number {
    return this.asNum(u?.tempSolutionSubmitted);
  }

  inProgressCount(u: any): number {
    const started = this.asNum(u?.tempSolutionstarted);
    const submitted = this.asNum(u?.tempSolutionSubmitted);
    return Math.max(0, started - submitted);
  }

  private parseUserDateToMs(raw: unknown): number {
    if (!raw) return 0;
    if (raw instanceof Date) return raw.getTime();
    if (typeof (raw as any)?.toDate === 'function') {
      return (raw as any).toDate().getTime();
    }
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private rebuildUserSolutionIndexes(): void {
    const solutionsByEmail = new Map<string, Solution[]>();

    for (const solution of this.everySolution) {
      const emails = new Set(
        this.normalizeParticipantEmails((solution as any).participants)
      );
      emails.forEach((email) => {
        if (!email) return;
        if (!solutionsByEmail.has(email)) {
          solutionsByEmail.set(email, []);
        }
        solutionsByEmail.get(email)!.push(solution);
      });
    }

    const statsByEmail = new Map<string, UserSolutionStats>();
    for (const [email, solutions] of solutionsByEmail.entries()) {
      const ordered = [...solutions].sort(
        (a, b) => this.solutionActivityMs(b) - this.solutionActivityMs(a)
      );
      solutionsByEmail.set(email, ordered);

      const submitted = ordered.filter((solution) => solution.finished === 'true')
        .length;
      const lastTrackedEditMs = ordered.reduce(
        (latest, solution) =>
          Math.max(latest, this.solutionTrackedEditMs(solution)),
        0
      );

      statsByEmail.set(email, {
        started: ordered.length,
        submitted,
        lastTrackedEditMs,
      });
    }

    this.userSolutionsByEmail = solutionsByEmail;
    this.userSolutionStatsByEmail = statsByEmail;

    for (const user of this.allUsers) {
      const stats = this.userSolutionStatsByEmail.get(
        this.normalizeEmail(user.email)
      );
      user.tempSolutionstarted = String(stats?.started ?? 0);
      user.tempSolutionSubmitted = String(stats?.submitted ?? 0);
    }
  }

  private solutionTrackedEditMs(solution: Solution): number {
    return this.parseUserDateToMs((solution as any).updatedAt);
  }

  private solutionSubstantiveEditMs(solution: Solution): number {
    return this.parseUserDateToMs((solution as any).lastSubstantiveEditAt);
  }

  private solutionFallbackMs(solution: Solution): number {
    return this.parseUserDateToMs(
      (solution as any).createdAt ??
        (solution as any).creationDate ??
        (solution as any).submissionDate
    );
  }

  private solutionActivityMs(solution: Solution): number {
    return (
      this.solutionTrackedEditMs(solution) || this.solutionFallbackMs(solution)
    );
  }

  private getUserSolutionStats(user: User): UserSolutionStats {
    return (
      this.userSolutionStatsByEmail.get(this.normalizeEmail(user.email)) ?? {
        started: 0,
        submitted: 0,
        lastTrackedEditMs: 0,
      }
    );
  }

  private formatDateTime(ms: number): string {
    return new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  private startOfDayMs(ms: number): number {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  private endOfDayMs(ms: number): number {
    const d = new Date(ms);
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  }

  private dayRangeForDaysAgo(daysAgo: number): { start: number; end: number } {
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    now.setDate(now.getDate() - daysAgo);
    return {
      start: this.startOfDayMs(now.getTime()),
      end: this.endOfDayMs(now.getTime()),
    };
  }

  private solutionBelongsToRealUsers(
    solution: Solution,
    realUserEmailSet: Set<string>
  ): boolean {
    const participantEmails = this.normalizeParticipantEmails(
      (solution as any).participants
    );
    const authorEmail = this.normalizeEmail((solution as any).authorEmail || '');
    const ownerEmail = this.normalizeEmail((solution as any).ownerEmail || '');

    return [...participantEmails, authorEmail, ownerEmail].some(
      (email) => email && realUserEmailSet.has(email)
    );
  }

  private solutionWorkedInRange(
    solution: Solution,
    startMs: number,
    endMs: number
  ): boolean {
    const activityMs = this.solutionSubstantiveEditMs(solution);
    return activityMs >= startMs && activityMs < endMs;
  }

  private getCustomSolutionEditRange():
    | { start?: number; end?: number }
    | null {
    const start = this.solutionEditStartDate
      ? this.startOfDayMs(new Date(this.solutionEditStartDate).getTime())
      : undefined;
    const end = this.solutionEditEndDate
      ? this.endOfDayMs(new Date(this.solutionEditEndDate).getTime())
      : undefined;

    if (start === undefined && end === undefined) return null;
    if (start !== undefined && Number.isNaN(start)) return null;
    if (end !== undefined && Number.isNaN(end)) return null;
    return { start, end };
  }

  private matchesSolutionEditFilter(user: User): boolean {
    if (this.solutionEditFilter === 'all') return true;

    const stats = this.getUserSolutionStats(user);
    if (this.solutionEditFilter === 'untracked') {
      return stats.started > 0 && !stats.lastTrackedEditMs;
    }

    const lastTrackedEditMs = stats.lastTrackedEditMs;
    if (!lastTrackedEditMs) return false;

    switch (this.solutionEditFilter) {
      case 'today': {
        const range = this.dayRangeForDaysAgo(0);
        return (
          lastTrackedEditMs >= range.start && lastTrackedEditMs <= range.end
        );
      }
      case 'yesterday': {
        const range = this.dayRangeForDaysAgo(1);
        return (
          lastTrackedEditMs >= range.start && lastTrackedEditMs <= range.end
        );
      }
      case 'two_days_ago': {
        const range = this.dayRangeForDaysAgo(2);
        return (
          lastTrackedEditMs >= range.start && lastTrackedEditMs <= range.end
        );
      }
      case 'three_days_ago': {
        const range = this.dayRangeForDaysAgo(3);
        return (
          lastTrackedEditMs >= range.start && lastTrackedEditMs <= range.end
        );
      }
      case 'last_7_days': {
        const start = this.startOfDayMs(Date.now() - 6 * 24 * 60 * 60 * 1000);
        return lastTrackedEditMs >= start;
      }
      case 'custom': {
        const range = this.getCustomSolutionEditRange();
        if (!range) return true;
        if (range.start !== undefined && lastTrackedEditMs < range.start) {
          return false;
        }
        if (range.end !== undefined && lastTrackedEditMs > range.end) {
          return false;
        }
        return true;
      }
      default:
        return true;
    }
  }

  setSolutionEditFilter(filter: SolutionEditFilterPreset): void {
    this.solutionEditFilter = filter;
  }

  clearSolutionEditRange(): void {
    this.solutionEditStartDate = '';
    this.solutionEditEndDate = '';
    if (this.solutionEditFilter === 'custom') {
      this.solutionEditFilter = 'all';
    }
  }

  get solutionEditFilterSummaryText(): string {
    const rows = this.solutionStepProgressRows;
    const trackedSolutions = rows.filter(
      (row) => this.solutionTrackedEditMs(row.solution) > 0
    ).length;
    const untrackedSolutions = rows.filter((row) => {
      const fallbackMs = this.solutionFallbackMs(row.solution);
      return !this.solutionTrackedEditMs(row.solution) && fallbackMs > 0;
    }).length;

    return `${this.filteredSolutionStepRows.length} matching solutions • ${trackedSolutions} with tracked edit times • ${untrackedSolutions} untracked legacy solutions`;
  }

  lastSolutionEditDisplay(user: User): string {
    const stats = this.getUserSolutionStats(user);
    if (stats.lastTrackedEditMs) {
      return this.formatDateTime(stats.lastTrackedEditMs);
    }
    if (stats.started > 0) {
      return 'Untracked legacy';
    }
    return 'No solutions';
  }

  lastSolutionEditSubtext(user: User): string {
    const stats = this.getUserSolutionStats(user);
    if (stats.lastTrackedEditMs) {
      return 'Tracked from solution edits';
    }
    if (stats.started > 0) {
      return 'Existing solutions without edit timestamps';
    }
    return 'No solution activity';
  }

  solutionEditDisplay(solution: Solution): string {
    const trackedMs = this.solutionTrackedEditMs(solution);
    if (trackedMs) {
      return `Last edited ${this.formatDateTime(trackedMs)}`;
    }

    const fallbackMs = this.solutionFallbackMs(solution);
    if (fallbackMs) {
      return `Created ${this.formatDateTime(fallbackMs)} (edit time not tracked)`;
    }

    return 'Edit time not tracked';
  }

  solutionEditTrackingLabel(solution: Solution): string {
    return this.solutionTrackedEditMs(solution) ? 'Tracked' : 'Legacy';
  }

  private matchesSolutionEditFilterForSolution(solution: Solution): boolean {
    const trackedEditMs = this.solutionTrackedEditMs(solution);
    if (this.solutionEditFilter === 'all') return true;

    if (this.solutionEditFilter === 'untracked') {
      return !trackedEditMs && this.solutionFallbackMs(solution) > 0;
    }

    if (!trackedEditMs) {
      return false;
    }

    switch (this.solutionEditFilter) {
      case 'today': {
        const range = this.dayRangeForDaysAgo(0);
        return trackedEditMs >= range.start && trackedEditMs <= range.end;
      }
      case 'yesterday': {
        const range = this.dayRangeForDaysAgo(1);
        return trackedEditMs >= range.start && trackedEditMs <= range.end;
      }
      case 'two_days_ago': {
        const range = this.dayRangeForDaysAgo(2);
        return trackedEditMs >= range.start && trackedEditMs <= range.end;
      }
      case 'three_days_ago': {
        const range = this.dayRangeForDaysAgo(3);
        return trackedEditMs >= range.start && trackedEditMs <= range.end;
      }
      case 'last_7_days': {
        const start = this.startOfDayMs(Date.now() - 6 * 24 * 60 * 60 * 1000);
        return trackedEditMs >= start;
      }
      case 'custom': {
        const range = this.getCustomSolutionEditRange();
        if (!range) return true;
        if (range.start !== undefined && trackedEditMs < range.start) {
          return false;
        }
        if (range.end !== undefined && trackedEditMs > range.end) {
          return false;
        }
        return true;
      }
      default:
        return true;
    }
  }

  private hasMeaningfulSavedContent(raw: unknown): boolean {
    if (raw === null || raw === undefined) return false;
    if (typeof raw !== 'string') {
      return Array.isArray(raw) ? raw.length > 0 : Boolean(raw);
    }

    const trimmed = raw.trim();
    if (!trimmed) return false;

    // Count embedded media/structured content as meaningful even if text is minimal.
    if (/<(img|figure|table|iframe|video|audio|embed)\b/i.test(trimmed)) {
      return true;
    }

    const withoutBreaks = trimmed
      .replace(/&nbsp;/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return withoutBreaks.length > 0;
  }

  private getSolutionTouchedSteps(solution: Solution): number[] {
    const status = (solution as any).status || {};
    return this.solutionStepGroups
      .filter((group) =>
        group.keys.some((key) => this.hasMeaningfulSavedContent(status[key]))
      )
      .map((group) => group.step);
  }

  private getSolutionPatternLabel(steps: number[]): string {
    if (!steps.length) return 'Empty';
    return steps.map((step) => `Step ${step}`).join(' + ');
  }

  get solutionStepProgressRows(): SolutionStepProgressRow[] {
    return [...this.everySolution]
      .map((solution) => {
        const touchedSteps = this.getSolutionTouchedSteps(solution);
        const currentStep = touchedSteps.length ? Math.max(...touchedSteps) : 0;
        const patternKey = touchedSteps.length ? touchedSteps.join('-') : 'empty';
        return {
          solution,
          solutionId: (solution.solutionId || '').trim(),
          title: (solution.title || 'Untitled Solution').trim() || 'Untitled Solution',
          touchedSteps,
          currentStep,
          isEmpty: touchedSteps.length === 0,
          lastActivityMs: this.solutionActivityMs(solution),
          patternKey,
          patternLabel: this.getSolutionPatternLabel(touchedSteps),
        };
      })
      .sort((a, b) => {
        const byActivity = b.lastActivityMs - a.lastActivityMs;
        if (byActivity !== 0) return byActivity;
        return a.title.localeCompare(b.title);
      });
  }

  get solutionCurrentStepCards(): Array<{
    key: SolutionCurrentStepFilter;
    label: string;
    subtitle: string;
    count: number;
  }> {
    const rows = this.solutionStepProgressRows;
    return [
      {
        key: 'empty',
        label: 'Empty',
        subtitle: 'No saved step content',
        count: rows.filter((row) => row.isEmpty).length,
      },
      {
        key: '1',
        label: 'Current: Step 1',
        subtitle: 'Problem State',
        count: rows.filter((row) => row.currentStep === 1).length,
      },
      {
        key: '2',
        label: 'Current: Step 2',
        subtitle: 'Preferred State',
        count: rows.filter((row) => row.currentStep === 2).length,
      },
      {
        key: '3',
        label: 'Current: Step 3',
        subtitle: 'Developing Solution',
        count: rows.filter((row) => row.currentStep === 3).length,
      },
      {
        key: '4',
        label: 'Current: Step 4',
        subtitle: 'Implementation',
        count: rows.filter((row) => row.currentStep === 4).length,
      },
    ];
  }

  get stepCoverageCards(): Array<{
    step: number;
    label: string;
    subtitle: string;
    count: number;
  }> {
    const rows = this.solutionStepProgressRows;
    return this.solutionStepGroups.map((group) => ({
      step: group.step,
      label: `${group.label} worked on`,
      subtitle: group.subtitle,
      count: rows.filter((row) => row.touchedSteps.includes(group.step)).length,
    }));
  }

  get solutionStepTrackerSummaryCards(): Array<{
    label: string;
    count: number;
    subtitle: string;
    helper: string;
  }> {
    const rows = this.solutionStepProgressRows;
    const currentCards = this.solutionCurrentStepCards;
    const coverageCards = this.stepCoverageCards;

    return [
      {
        label: 'Empty',
        count: currentCards.find((card) => card.key === 'empty')?.count ?? 0,
        subtitle: 'No saved step content',
        helper: 'Nothing has been saved in Steps 1 to 4 for these solutions.',
      },
      {
        label: 'Started',
        count:
          rows.length -
          (currentCards.find((card) => card.key === 'empty')?.count ?? 0),
        subtitle: 'At least some content saved',
        helper: 'These solutions have at least one saved answer somewhere in Steps 1 to 4.',
      },
      {
        label: 'Current Step 4',
        count: currentCards.find((card) => card.key === '4')?.count ?? 0,
        subtitle: 'Highest completed step',
        helper: 'Step 4 is the highest step with saved content for these solutions.',
      },
      {
        label: 'Step 1 worked on',
        count: coverageCards.find((card) => card.step === 1)?.count ?? 0,
        subtitle: 'Any Step 1 content',
        helper: 'Includes every solution with any saved content in Step 1, even if it later moved to Steps 2, 3, or 4.',
      },
      {
        label: 'Step 4 worked on',
        count: coverageCards.find((card) => card.step === 4)?.count ?? 0,
        subtitle: 'Any Step 4 content',
        helper: 'Includes every solution with any saved content in Step 4.',
      },
    ];
  }

  get solutionStepPatterns(): Array<{
    key: string;
    label: string;
    count: number;
  }> {
    const counts = new Map<string, { label: string; count: number }>();
    for (const row of this.solutionStepProgressRows) {
      const existing = counts.get(row.patternKey);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(row.patternKey, {
          label: row.patternLabel,
          count: 1,
        });
      }
    }

    return Array.from(counts.entries())
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => {
        const byCount = b.count - a.count;
        if (byCount !== 0) return byCount;
        return a.label.localeCompare(b.label);
      });
  }

  get filteredSolutionStepRows(): SolutionStepProgressRow[] {
    const term = this.solutionStepSearchTerm.trim().toLowerCase();
    return this.solutionStepProgressRows.filter((row) => {
      if (!this.matchesSolutionEditFilterForSolution(row.solution)) {
        return false;
      }
      if (this.solutionCurrentStepFilter === 'empty' && !row.isEmpty) {
        return false;
      }
      if (
        this.solutionCurrentStepFilter !== 'all' &&
        this.solutionCurrentStepFilter !== 'empty' &&
        row.currentStep !== Number(this.solutionCurrentStepFilter)
      ) {
        return false;
      }

      if (!term) return true;
      return (
        row.title.toLowerCase().includes(term) ||
        row.solutionId.toLowerCase().includes(term) ||
        row.patternLabel.toLowerCase().includes(term)
      );
    });
  }

  setSolutionCurrentStepFilter(filter: SolutionCurrentStepFilter): void {
    this.solutionCurrentStepFilter = filter;
  }

  toggleSolutionStepTracker(): void {
    this.solutionStepTrackerOpen = !this.solutionStepTrackerOpen;
  }

  solutionCurrentStepDisplay(row: SolutionStepProgressRow): string {
    return row.isEmpty ? 'Empty' : `Step ${row.currentStep}`;
  }

  solutionTouchedStepsDisplay(row: SolutionStepProgressRow): string {
    return row.patternLabel;
  }

  solutionLastActivityDisplay(row: SolutionStepProgressRow): string {
    if (row.lastActivityMs) {
      return this.formatDateTime(row.lastActivityMs);
    }
    return 'No tracked activity';
  }

  lastActiveDisplay(user: User): string {
    const authByUid = user.uid ? this.authLastSignInByUid.get(user.uid) : '';
    const authByEmail = this.authLastSignInByEmail.get(
      this.normalizeEmail(user.email)
    );
    const ms = this.parseUserDateToMs(
      user.lastActiveAt || authByUid || authByEmail || user.lastLogin
    );
    if (!ms) return 'Never';
    return new Date(ms).toLocaleDateString('en-US', {
      month: '2-digit',
      day: '2-digit',
      year: 'numeric',
    });
  }

  private async loadAuthLastSignIns(): Promise<void> {
    const uids = this.allUsers
      .map((u) => (u.uid || '').trim())
      .filter((uid) => uid.length > 0);
    const emails = this.allUsers
      .map((u) => this.normalizeEmail(u.email))
      .filter((email) => email.length > 0);

    if (!uids.length && !emails.length) {
      this.authLastSignInByUid.clear();
      this.authLastSignInByEmail.clear();
      this.lastAuthSyncKey = '';
      return;
    }

    const syncKey = [...uids].sort().join('|') + '::' + [...emails].sort().join('|');
    if (syncKey === this.lastAuthSyncKey) return;
    this.lastAuthSyncKey = syncKey;

    try {
      const callable = this.fns.httpsCallable('getAuthLastSignInMap');
      const result: any = await firstValueFrom(callable({ uids, emails }));
      const byUid = result?.lastSignInByUid || {};
      const byEmail = result?.lastSignInByEmail || {};

      this.authLastSignInByUid.clear();
      for (const [uid, value] of Object.entries(byUid)) {
        const normalized = String(value || '').trim();
        if (normalized) this.authLastSignInByUid.set(uid, normalized);
      }

      this.authLastSignInByEmail.clear();
      for (const [email, value] of Object.entries(byEmail)) {
        const normalized = String(value || '').trim();
        if (normalized) {
          this.authLastSignInByEmail.set(this.normalizeEmail(email), normalized);
        }
      }
    } catch (error) {
      console.warn('Unable to load Firebase Auth sign-in metadata', error);
    }
  }

  // ===== Dashboard Stats =====
  get dashboardStats() {
    const userPool = this.reportingUsers;
    const totalUsers = userPool.length;
    const totalSolutions = this.everySolution.length;

    // Count unique finished and in-progress solutions
    const totalFinished = this.everySolution.filter(
      (sol) => sol.finished === 'true'
    ).length;
    const totalInProgress = this.everySolution.filter(
      (sol) => sol.finished !== 'true'
    ).length;

    const completionRate =
      totalSolutions > 0
        ? Math.round((totalFinished / totalSolutions) * 100)
        : 0;
    const unsubscribedCount = userPool.filter((u) =>
      this.isUnsubscribed(u.email)
    ).length;

    // Users with at least one solution
    const activeUsers = userPool.filter(
      (u) => this.asNum(u.tempSolutionstarted) > 0
    ).length;

    // Engagement rate
    const engagementRate =
      totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0;

    return {
      totalUsers,
      totalSolutions,
      totalFinished,
      totalInProgress,
      completionRate,
      unsubscribedCount,
      activeUsers,
      engagementRate,
    };
  }

  toggleSelectAll(checked: boolean) {
    this.allSelected = checked && this.filteredUsers.length > 0;
    this.selected.clear();
    if (checked) {
      this.filteredUsers.forEach((u) => {
        if (u.email) this.selected.add(this.normalizeEmail(u.email));
      });
    }
  }

  toggleSelect(email: string, checked: boolean) {
    const norm = this.normalizeEmail(email);
    if (checked) this.selected.add(norm);
    else this.selected.delete(norm);

    this.allSelected =
      this.filteredUsers.length > 0 &&
      this.filteredUsers.every(
        (u) => u.email && this.selected.has(this.normalizeEmail(u.email))
      );
  }
  getPendingSolutions(email: string) {
    const normalized = (email || '').trim().toLowerCase();

    const mine = this.everySolution.filter((sol) => {
      const emails = this.normalizeParticipantEmails((sol as any).participants);
      return emails.includes(normalized);
    });

    const unfinished = mine.filter(
      (sol) => !(sol as any).finished || (sol as any).finished === 'false'
    );

    return unfinished.map((sol) => {
      const fallbackImg =
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/blogs%2Fgeneric-image.jpg?alt=media&token=c4e8d393-50e6-4080-bfcd-923848db7007';

      const rawTime: any =
        (sol as any).updatedAt ?? (sol as any).createdAt ?? '';
      const lastUpdated =
        rawTime && typeof rawTime.toDate === 'function'
          ? rawTime.toDate().toISOString()
          : rawTime;

      // Resolve participants to {name,email}[]
      const emails = this.normalizeParticipantEmails((sol as any).participants);
      const participants = emails.map((e) => {
        const fromDir = this.userDirectory.get(e);
        return {
          name: fromDir?.name || e,
          email: e,
        };
      });

      const meetLink =
        (sol as any).meetLink ||
        (sol as any).meetingLink ||
        (sol as any).meetURL ||
        '';

      return {
        title: (sol as any).title ?? 'Untitled',
        summary: ((sol as any).description ?? '').slice(0, 220),
        image: (sol as any).image ?? fallbackImg,
        lastUpdated,
        ctaUrl: `https://newworld-game.org/dashboard/${
          (sol as any).solutionId
        }`,
        participants, // NEW
        meetLink: String(meetLink || ''), // NEW
      };
    });
  }

  openReminderModal(mode: 'selected' | 'all' = 'selected') {
    this.targetMode = mode;
    this.reminderOpen = true;
  }

  closeReminderModal() {
    this.reminderOpen = false;
  }

  get selectedRecipientEmails(): string[] {
    return this.allUsers
      .map((u) => this.normalizeEmail(u.email))
      .filter((email) => email && this.selected.has(email));
  }

  private userActivityMs(user: User): number {
    const authByUid = user.uid ? this.authLastSignInByUid.get(user.uid) : '';
    const authByEmail = this.authLastSignInByEmail.get(
      this.normalizeEmail(user.email)
    );
    return this.parseUserDateToMs(
      user.lastActiveAt || authByUid || authByEmail || user.lastLogin
    );
  }

  private percentChange(current: number, previous: number): number {
    if (previous <= 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  }

  percentLabel(value: number): string {
    return `${value > 0 ? '+' : ''}${value}%`;
  }

  get weeklyActivityMetrics() {
    const nowMs = Date.now();
    const weekMs = this.weeklyActivityWindowDays * 24 * 60 * 60 * 1000;
    const weekStartMs =
      nowMs - weekMs;
    const previousWeekStartMs = weekStartMs - weekMs;
    const userPool = this.reportingUsers;
    const totalUsers = userPool.length;
    const weeklyActiveUsers = userPool.filter(
      (u) => this.userActivityMs(u) >= weekStartMs
    ).length;
    const previousWeeklyActiveUsers = userPool.filter((u) => {
      const activeMs = this.userActivityMs(u);
      return activeMs >= previousWeekStartMs && activeMs < weekStartMs;
    }).length;
    const weeklyNewSignups = userPool.filter(
      (u) => this.data.parseDateMMDDYYYY(u.dateJoined) >= weekStartMs
    ).length;
    const previousWeeklyNewSignups = userPool.filter((u) => {
      const joinedMs = this.data.parseDateMMDDYYYY(u.dateJoined);
      return joinedMs >= previousWeekStartMs && joinedMs < weekStartMs;
    }).length;
    const reportingUserEmailSet = new Set(
      userPool
        .map((u) => this.normalizeEmail(u.email))
        .filter((email) => email.length > 0)
    );
    const totalOpenSolutions = this.everySolution.filter((sol) => {
      if ((sol as any).finished === 'true') return false;
      return this.solutionBelongsToRealUsers(sol, reportingUserEmailSet);
    }).length;
    const weeklyWorkedSolutions = this.everySolution.filter(
      (sol) =>
        this.solutionBelongsToRealUsers(sol, reportingUserEmailSet) &&
        this.solutionWorkedInRange(sol, weekStartMs, nowMs)
    ).length;
    const previousWeeklyWorkedSolutions = this.everySolution.filter(
      (sol) =>
        this.solutionBelongsToRealUsers(sol, reportingUserEmailSet) &&
        this.solutionWorkedInRange(sol, previousWeekStartMs, weekStartMs)
    ).length;

    const weeklyActiveRate =
      totalUsers > 0
        ? Math.round((weeklyActiveUsers / totalUsers) * 100)
        : 0;
    const weeklyActiveIncreasePct = this.percentChange(
      weeklyActiveUsers,
      previousWeeklyActiveUsers
    );
    const weeklySignupIncreasePct = this.percentChange(
      weeklyNewSignups,
      previousWeeklyNewSignups
    );
    const weeklyWorkedSolutionsIncreasePct = this.percentChange(
      weeklyWorkedSolutions,
      previousWeeklyWorkedSolutions
    );

    return {
      totalUsers,
      weeklyActiveUsers,
      weeklyNewSignups,
      totalOpenSolutions,
      weeklyWorkedSolutions,
      previousWeeklyWorkedSolutions,
      weeklyActiveRate,
      previousWeeklyActiveUsers,
      previousWeeklyNewSignups,
      weeklyActiveIncreasePct,
      weeklySignupIncreasePct,
      weeklyWorkedSolutionsIncreasePct,
      windowStartMs: weekStartMs,
      previousWeekStartMs,
      nowMs,
    };
  }

  private weeklyWorkedSolutionsForReport() {
    const m = this.weeklyActivityMetrics;
    const reportingUserEmailSet = new Set(
      this.reportingUsers
        .map((u) => this.normalizeEmail(u.email))
        .filter((email) => email.length > 0)
    );

    return this.everySolution
      .filter(
        (sol) =>
          this.solutionBelongsToRealUsers(sol, reportingUserEmailSet) &&
          this.solutionWorkedInRange(sol, m.windowStartMs, m.nowMs)
      )
      .sort(
        (a, b) =>
          this.solutionSubstantiveEditMs(b) - this.solutionSubstantiveEditMs(a)
      )
      .slice(0, 12)
      .map((sol) => {
        const teamMembers = this.solutionTeamMembersForReport(sol);
        return {
          title: String((sol as any).title || 'Untitled').trim() || 'Untitled',
          description: String((sol as any).description || '').trim(),
          solutionArea: String((sol as any).solutionArea || '').trim(),
          strategyReview: String((sol as any).strategyReview || '').trim(),
          content: String((sol as any).content || '').trim(),
          teamMembers,
          excludedIdentities: [
            ...teamMembers,
            String((sol as any).authorName || '').trim(),
            String((sol as any).ownerName || '').trim(),
            String((sol as any).authorEmail || '').trim(),
            String((sol as any).ownerEmail || '').trim(),
            ...this.normalizeParticipantEmails((sol as any).participants),
          ].filter(Boolean),
          lastActivityMs: this.solutionSubstantiveEditMs(sol),
          dashboardUrl: `https://newworld-game.org/dashboard/${
            (sol as any).solutionId || ''
          }`,
        };
      });
  }

  private cleanWeeklyVideoScriptSource(
    value: unknown,
    maxLength = 12000
  ): string {
    const decoded = String(value || '')
      .replace(/<br\s*\/?\s*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/(p|div|li|h[1-6]|section|article|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;|&#34;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&#(\d+);/g, (_match, code) =>
        String.fromCharCode(Number(code))
      )
      .replace(/\r/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (decoded.length <= maxLength) return decoded;
    return `${decoded.slice(0, maxLength).trimEnd()}…`;
  }

  private redactWeeklyVideoScriptIdentities(
    value: unknown,
    excludedIdentities: string[],
    maxLength: number
  ): string {
    let text = this.cleanWeeklyVideoScriptSource(value, maxLength);
    text = text.replace(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      '[email omitted]'
    );

    const identities = Array.from(
      new Set(
        excludedIdentities
          .map((identity) => this.cleanWeeklyVideoScriptSource(identity, 300))
          .filter((identity) => identity.length >= 3 && !identity.includes('@'))
      )
    ).sort((a, b) => b.length - a.length);

    for (const identity of identities) {
      const escaped = identity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escaped, 'gi'), '[team member omitted]');
    }

    return text;
  }

  generateWeeklyVideoScriptPrompt() {
    const metrics = this.weeklyActivityMetrics;
    const solutions = this.weeklyWorkedSolutionsForReport();
    const reportingWindow = `${this.formatDateMDY(
      metrics.windowStartMs
    )} to ${this.formatDateMDY(metrics.nowMs)}`;

    const solutionSources = solutions.length
      ? solutions
          .map((solution, index) => {
            const title = this.redactWeeklyVideoScriptIdentities(
              solution.title,
              solution.excludedIdentities,
              300
            );
            const area = this.redactWeeklyVideoScriptIdentities(
              solution.solutionArea,
              solution.excludedIdentities,
              500
            );
            const description = this.redactWeeklyVideoScriptIdentities(
              solution.description,
              solution.excludedIdentities,
              2500
            );
            const strategyReview = this.redactWeeklyVideoScriptIdentities(
              solution.strategyReview,
              solution.excludedIdentities,
              12000
            );
            const additionalContent = strategyReview
              ? ''
              : this.redactWeeklyVideoScriptIdentities(
                  solution.content,
                  solution.excludedIdentities,
                  5000
                );

            return [
              `## Solution ${index + 1}: ${title || 'Untitled solution'}`,
              area ? `Solution area: ${area}` : '',
              description ? `Description: ${description}` : '',
              strategyReview
                ? `Strategy Review:\n${strategyReview}`
                : additionalContent
                  ? `Available solution content:\n${additionalContent}`
                  : 'No narrative content is available for this solution.',
            ]
              .filter(Boolean)
              .join('\n\n');
          })
          .join('\n\n---\n\n')
      : 'No solutions had saved writing activity during this reporting window.';

    this.weeklyVideoScriptPrompt = `Create a complete, ready-to-read presenter script for this week's Global Solutions Lab video intelligence brief.

The presenter is Sofia, an AI colleague. Write in a natural, energetic, warm, and engaging voice that sounds excellent when spoken aloud. Use the supplied solution material as the source of truth and transform it into a cohesive story rather than merely summarizing fields.

PRIVACY AND ACCURACY RULES
- Do not mention or infer author names, owner names, participant names, team-member names, email addresses, or report recipients.
- Solution/project titles are allowed and should be used when they make the story clearer.
- Do not invent facts, statistics, outcomes, partnerships, dates, or claims. If a detail is not supported below, leave it out.
- Describe proposals as proposals and completed work as completed work. Do not make a developing idea sound already implemented.
- Focus on the substance of each problem, preferred future, proposed solution, implementation approach, intended impact, and measurable goals.

SCRIPT REQUIREMENTS
- Output only the finished script in polished Markdown. Do not include planning notes or explain your process.
- Begin with the title "Global Solutions Lab Weekly Intelligence Brief" and the subtitle "Presented by Sofia."
- Open with "Hello, everyone! I'm Sofia, your AI colleague..." and welcome viewers to this week's report.
- Include a short, tasteful, human-sounding moment of humor near the opening, without making light of the problems.
- Give every supplied solution its own clear section with smooth spoken transitions between sections.
- For each solution, explain why the challenge matters, what the team is developing, what a better future would look like, and how progress could be measured when the source supports those points.
- Connect related themes across the solutions and emphasize systems thinking, practical local action, collaboration, and measurable impact.
- Use short paragraphs, varied sentence length, and occasional one-sentence emphasis so the script is easy for a presenter to deliver.
- Avoid repetitive openings such as "another team" in every section. Vary the transitions.
- End with a "One Platform, Many Solutions" synthesis, an invitation to join or invite someone to the Global Solutions Lab Platform, and Sofia's thank-you/sign-off.
- Aim for roughly 120 to 180 spoken words per solution, plus a concise opening and closing. Prioritize clarity over forcing a specific length.

REPORTING CONTEXT
- Reporting window: ${reportingWindow}
- Solutions with saved writing activity: ${solutions.length}

SOURCE MATERIAL
The source below intentionally excludes people's names and contact information.

${solutionSources}`;

    this.weeklyVideoScriptPromptCopied = false;
    this.weeklyVideoScriptPromptError = '';
  }

  async copyWeeklyVideoScriptPrompt() {
    if (!this.weeklyVideoScriptPrompt) {
      this.generateWeeklyVideoScriptPrompt();
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is not available in this browser.');
      }
      await navigator.clipboard.writeText(this.weeklyVideoScriptPrompt);
      this.weeklyVideoScriptPromptCopied = true;
      this.weeklyVideoScriptPromptError = '';
      window.setTimeout(() => {
        this.weeklyVideoScriptPromptCopied = false;
      }, 2500);
    } catch (error: any) {
      this.weeklyVideoScriptPromptCopied = false;
      this.weeklyVideoScriptPromptError =
        error?.message || 'Could not copy the prompt. Select the text and copy it manually.';
    }
  }

  private solutionTeamMembersForReport(solution: Solution): string[] {
    const emails = new Set(
      this.normalizeParticipantEmails((solution as any).participants)
    );
    [
      this.normalizeEmail((solution as any).authorEmail),
      this.normalizeEmail((solution as any).ownerEmail),
    ]
      .filter(Boolean)
      .forEach((email) => emails.add(email));

    return Array.from(emails).map(
      (email) => this.userDirectory.get(email)?.name || email
    );
  }

  private buildWeeklyActivityReportHtml(): string {
    const m = this.weeklyActivityMetrics;
    const workedSolutions = this.weeklyWorkedSolutionsForReport();
    const generatedAt = this.formatDateMDY(m.nowMs);
    const fromDate = this.formatDateMDY(m.windowStartMs);
    const toDate = this.formatDateMDY(m.nowMs);
    const activeDeltaColor = m.weeklyActiveIncreasePct >= 0 ? '#059669' : '#dc2626';
    const signupDeltaColor = m.weeklySignupIncreasePct >= 0 ? '#059669' : '#dc2626';
    const workedDeltaColor =
      m.weeklyWorkedSolutionsIncreasePct >= 0 ? '#059669' : '#dc2626';
    const logoUrl = 'https://newworld-game.org/assets/img/gsl-logo.png';
    const safe = (value: unknown) =>
      String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const metricCard = (
      label: string,
      value: string | number,
      detail?: string,
      detailColor = '#64748b'
    ) => `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dbe3ef;border-radius:14px;background:#f8fafc;">
        <tr>
          <td style="padding:16px 16px 14px;vertical-align:top;">
            <div style="font-size:12px;line-height:1.4;color:#64748b;text-transform:uppercase;letter-spacing:.04em;font-weight:700;">${safe(label)}</div>
            <div style="padding-top:6px;font-size:28px;line-height:1.1;font-weight:800;color:#0f172a;">${safe(value)}</div>
            ${
              detail
                ? `<div style="padding-top:8px;font-size:12px;line-height:1.5;color:${detailColor};font-weight:700;">${safe(detail)}</div>`
                : ''
            }
          </td>
        </tr>
      </table>
    `;
    const workedSolutionsHtml = workedSolutions.length
      ? workedSolutions
          .map((solution) => {
            const meta = [
              solution.teamMembers.length
                ? `Team (${solution.teamMembers.length}): ${solution.teamMembers.join(', ')}`
                : 'Team not listed',
              solution.solutionArea,
              `Last written edit ${this.formatDateMDY(solution.lastActivityMs)}`,
            ]
              .filter(Boolean)
              .join(' • ');
            const description = solution.description
              ? safe(
                  solution.description.length > 180
                    ? `${solution.description.slice(0, 177)}...`
                    : solution.description
                )
              : '';

            return `
              <tr>
                <td style="padding:0 0 14px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dbe3ef;border-radius:14px;background:#ffffff;">
                    <tr>
                      <td style="padding:16px 18px;">
                        <div style="font-size:18px;line-height:1.35;font-weight:800;color:#0f172a;">
                          <a href="${safe(solution.dashboardUrl)}" style="color:#0f172a;text-decoration:none;">${safe(solution.title)}</a>
                        </div>
                        <div style="padding-top:6px;font-size:12px;line-height:1.5;color:#64748b;">${safe(meta)}</div>
                        ${
                          description
                            ? `<div style="padding-top:10px;font-size:14px;line-height:1.7;color:#475569;">${description}</div>`
                            : ''
                        }
                        <div style="padding-top:14px;">
                          <a href="${safe(solution.dashboardUrl)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:999px;padding:9px 14px;font-size:12px;font-weight:700;letter-spacing:.02em;">
                            Open solution
                          </a>
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            `;
          })
          .join('')
      : `
        <tr>
          <td>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dbe3ef;border-radius:14px;background:#ffffff;">
              <tr>
                <td style="padding:18px;font-size:14px;line-height:1.7;color:#475569;">
                  No real-user solutions had saved writing activity during this reporting window.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `;

    return `
      <div style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,ui-sans-serif,system-ui,Arial,sans-serif;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
          <tr>
            <td align="center">
              <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;">
                <tr>
                  <td align="center" style="padding:0 20px 16px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;">
                      <tr>
                        <td style="vertical-align:middle;padding-right:8px;">
                          <img src="${logoUrl}" alt="Global Solutions Lab" width="40" style="display:block;width:40px;max-width:40px;height:auto;">
                        </td>
                        <td style="vertical-align:middle;">
                          <span style="font-size:20px;line-height:1.1;font-weight:800;color:#0f172a;letter-spacing:-0.01em;">Global Solutions Lab</span>
                          <div style="font-size:11px;line-height:1.35;font-weight:600;color:#64748b;">Developing solutions for global and local problems.</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="background:#ffffff;border:1px solid #dbe3ef;border-radius:16px;overflow:hidden;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:12px 24px;background:linear-gradient(90deg,#0f766e 0%,#0ea5a3 100%);font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#ecfeff;font-weight:700;">
                          Weekly Activity Report
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:22px 24px 8px;">
                          <h2 style="margin:0;color:#0f172a;font-size:24px;line-height:1.2;font-weight:800;">Global Solutions Lab Community Snapshot</h2>
                          <p style="margin:8px 0 0;color:#475569;font-size:13px;">
                            Reporting window: <strong>${fromDate}</strong> to <strong>${toDate}</strong>
                          </p>
                        </td>
                      </tr>
                    </table>

                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">
                      <tr>
                        <td style="padding:0 16px 8px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">
                            <tr>
                              <td width="33.33%" style="padding:8px;vertical-align:top;">
                                ${metricCard('Total Users', m.totalUsers)}
                              </td>
                              <td width="33.33%" style="padding:8px;vertical-align:top;">
                                ${metricCard('Total Open Solutions', m.totalOpenSolutions)}
                              </td>
                              <td width="33.33%" style="padding:8px;vertical-align:top;">
                                ${metricCard(
                                  'Solutions Worked On',
                                  m.weeklyWorkedSolutions,
                                  `${this.percentLabel(
                                    m.weeklyWorkedSolutionsIncreasePct
                                  )} vs prev week`,
                                  workedDeltaColor
                                )}
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:0 16px 6px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">
                            <tr>
                              <td width="50%" style="padding:8px;vertical-align:top;">
                                ${metricCard(
                                  'Weekly Active Users',
                                  m.weeklyActiveUsers,
                                  `${m.weeklyActiveRate}% active • ${this.percentLabel(
                                    m.weeklyActiveIncreasePct
                                  )} vs prev week`,
                                  activeDeltaColor
                                )}
                              </td>
                              <td width="50%" style="padding:8px;vertical-align:top;">
                                ${metricCard(
                                  'New Signups',
                                  m.weeklyNewSignups,
                                  `${this.percentLabel(
                                    m.weeklySignupIncreasePct
                                  )} vs prev week`,
                                  signupDeltaColor
                                )}
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:10px 24px 4px;">
                          <div style="font-size:12px;line-height:1.6;color:#64748b;">
                            Window: ${this.formatLogTimestamp(
                              m.windowStartMs
                            )} to ${this.formatLogTimestamp(m.nowMs)}
                          </div>
                          <div style="padding-top:4px;font-size:11px;line-height:1.6;color:#94a3b8;">
                            Weekly Active Users includes people who logged in or were active in the system; Solutions Worked On only counts saved writing activity.
                          </div>
                        </td>
                      </tr>
                    </table>

                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:12px 24px 4px;">
                          <div style="font-size:12px;line-height:1.4;color:#0f766e;text-transform:uppercase;letter-spacing:.08em;font-weight:800;">
                            Weekly Solution Activity
                          </div>
                          <h3 style="margin:8px 0 0;font-size:22px;line-height:1.25;font-weight:800;color:#0f172a;">
                            Solutions worked on this week
                          </h3>
                          <p style="margin:8px 0 0;font-size:14px;line-height:1.7;color:#475569;">
                            This list only includes solutions with saved writing activity during this reporting window. New solution creation, simple logins, and page visits are excluded.
                          </p>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:16px 24px 8px;">
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            ${workedSolutionsHtml}
                          </table>
                        </td>
                      </tr>
                    </table>

                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:12px 24px 20px;">
                          <a href="https://newworld-game.org/user-management" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:700;">
                            Open Global Solutions Lab Admin
                          </a>
                        </td>
                      </tr>
                    </table>

                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-top:1px solid #e2e8f0;padding:12px 24px;background:#f8fafc;font-size:12px;color:#64748b;">
                          Sent by <strong style="color:#0f172a;">Global Solutions Lab</strong> •
                          <a href="https://newworld-game.org" style="color:#0f766e;text-decoration:none;">Global Solutions Lab</a><br>
                          Generated on ${generatedAt}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  openWeeklyActivityModal() {
    if (!this.selectedRecipientEmails.length) {
      alert('Select at least one recipient first.');
      return;
    }
    const end = this.formatDateMDY(Date.now());
    this.weeklyActivitySubject = `Weekly Activity Report • ${end}`;
    this.weeklyActivityPreviewHtml = this.buildWeeklyActivityReportHtml();
    this.weeklyActivityError = '';
    this.weeklyActivitySent = false;
    this.weeklyVideoScriptPrompt = '';
    this.weeklyVideoScriptPromptCopied = false;
    this.weeklyVideoScriptPromptError = '';
    this.weeklyActivityOpen = true;
  }

  closeWeeklyActivityModal() {
    this.weeklyActivityOpen = false;
  }

  regenerateWeeklyActivityReport() {
    this.weeklyActivityPreviewHtml = this.buildWeeklyActivityReportHtml();
    this.weeklyActivitySent = false;
    this.weeklyActivityError = '';
    this.weeklyVideoScriptPrompt = '';
    this.weeklyVideoScriptPromptCopied = false;
    this.weeklyVideoScriptPromptError = '';
  }

  async sendWeeklyActivityReport() {
    if (this.weeklyActivitySending) return;
    const recipients = this.selectedRecipientEmails;
    if (!recipients.length) {
      this.weeklyActivityError = 'No selected recipients.';
      return;
    }

    this.weeklyActivitySending = true;
    this.weeklyActivitySent = false;
    this.weeklyActivityError = '';

    try {
      if (!this.weeklyActivityPreviewHtml) {
        this.regenerateWeeklyActivityReport();
      }

      const sendBulkHtml = this.fns.httpsCallable('sendBulkHtml');
      await firstValueFrom(
        sendBulkHtml({
          title: 'Weekly Activity Report',
          subject: this.weeklyActivitySubject,
          preheader: 'Global Solutions Lab weekly activity summary',
          from: 'newworld@newworld-game.org',
          recipients,
          html: this.weeklyActivityPreviewHtml,
        })
      );

      this.weeklyActivitySent = true;
      alert(`Weekly activity report sent to ${recipients.length} recipient(s).`);
      this.closeWeeklyActivityModal();
    } catch (error: any) {
      console.error('weekly activity send error', error);
      this.weeklyActivityError =
        error?.message || 'Failed to send weekly activity report.';
    } finally {
      this.weeklyActivitySending = false;
    }
  }

  // Small helper: nice first name
  private firstNameOf(u: any): string {
    return (u?.firstName || (u?.displayName || '')?.split(' ')[0] || '').trim();
  }

  // Build the HTML content that your SendGrid template will inject as {{content}}
  private buildWeeklyContentHTML(user: any, introHtml: string) {
    const homeUrl = 'https://newworld-game.org/';
    const pending = this.getPendingSolutions(user.email || '');
    const fname = this.firstNameOf(user) || 'there';

    const safe = (s: string) => (s || '').replace(/<script/gi, '&lt;script');

    const cards = pending
      .slice(0, 8)
      .map((p) => {
        const img =
          p.image ||
          'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/blogs%2Fgeneric-image.jpg?alt=media&token=c4e8d393-50e6-4080-bfcd-923848db7007';
        return `
      <tr>
        <td style="padding:12px;border:1px solid #e5e7eb;border-radius:12px">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
            <tr>
              <td width="72" valign="top" style="padding-right:12px">
                <img src="${img}" alt="" width="72" height="72" style="border-radius:8px;display:block;object-fit:cover"/>
              </td>
              <td valign="top">
                <div style="font-weight:600;color:#0f172a">${safe(
                  p.title
                )}</div>
                <div style="font-size:12px;line-height:1.5;color:#475569;margin:6px 0 10px">${safe(
                  p.summary
                )}</div>
                <a href="${
                  p.ctaUrl
                }" style="display:inline-block;background:#059669;color:#ffffff;
                   text-decoration:none;border-radius:8px;padding:6px 10px;font-size:12px">Continue</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>`;
      })
      .join('');

    const listSection = pending.length
      ? `
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;border-spacing:0 12px">
        ${cards}
      </table>`
      : `
      <div style="margin-top:8px;font-size:14px;color:#475569">
        <p>You have no pending solutions — great! Explore new challenges and start something bold:</p>
      </div>
      <p>
        <a href="${homeUrl}" style="display:inline-block;background:#111827;color:#ffffff;
           text-decoration:none;border-radius:10px;padding:10px 14px;font-weight:600">Go to Global Solutions Lab</a>
      </p>`;

    return `
  <div style="font-family:Inter,ui-sans-serif,system-ui,Arial,sans-serif">
    <p style="margin:0 0 10px;color:#0f172a">Hi ${safe(fname)},</p>
    <div style="margin-bottom:12px;color:#334155;font-size:14px;line-height:1.6">
      ${introHtml || ''}
    </div>
    ${listSection}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0"/>
    <p style="font-size:12px;color:#64748b">Sent by Global Solutions Lab • <a href="${homeUrl}" style="color:#059669;text-decoration:none">Global Solutions Lab</a></p>
  </div>`;
  }

  // Send flow: builds personalized content per recipient and calls the CF
  private formatDateForEmail(raw: any): string {
    // Accept ISO string or Firestore Timestamp
    const d =
      raw && typeof raw.toDate === 'function' ? raw.toDate() : new Date(raw);
    if (!d || isNaN(d.getTime())) return '';
    // e.g., Sep 4, 2025
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  async sendWeeklyReminders() {
    if (this.sending) return;
    this.sending = true;

    try {
      const basePool =
        this.targetMode === 'all'
          ? this.usersByBotMode
          : this.usersByBotMode.filter(
              (u) => u.email && this.selected.has(this.normalizeEmail(u.email))
            );

      // Respect unsubscribes unless explicitly overridden
      const pool = this.disregardUnsubs
        ? basePool
        : basePool.filter((u) => !this.isUnsubscribed(u.email));

      const skipped = basePool.length - pool.length;

      const weeklyReminder = this.fns.httpsCallable('weeklyReminder');

      for (const u of pool) {
        const email = this.normalizeEmail(u.email);
        if (!email) continue;

        const pending = this.getPendingSolutions(email)
          .slice(0, 8)
          .map((p) => ({
            title: p.title,
            summary: p.summary,
            image: p.image,
            lastUpdated: p.lastUpdated
              ? this.formatDateForEmail(p.lastUpdated)
              : '',
            ctaUrl: p.ctaUrl,
            meetLink: p.meetLink || '',
            participants: p.participants || [],
          }));

        const payload = {
          email,
          subject: this.reminderSubject,
          userFirstName: this.firstNameOf(u) || 'there',
          intro_html: this.reminderIntroHtml,
          solutions: pending,
          hasSolutions: pending.length > 0,
          homeUrl: 'https://newworld-game.org',
          author: `${this.auth.currentUser.firstName} ${this.auth.currentUser.lastName}`,
          unsubscribeUrl: this.unsubscribeUrlFor(email),
        };

        console.log(
          'Send weeklyReminder ->',
          email,
          'solutions:',
          pending.length
        );
        await firstValueFrom(weeklyReminder(payload));
        await new Promise((res) => setTimeout(res, 80));
      }

      alert(
        `Weekly reminder sent to ${pool.length} recipient(s).` +
          (skipped > 0 && !this.disregardUnsubs
            ? ` Skipped ${skipped} unsubscribed.`
            : '')
      );
      this.closeReminderModal();
    } catch (e) {
      console.error('weekly reminder error', e);
      alert('An error occurred while sending reminders. Check console/logs.');
    } finally {
      this.sending = false;
    }
  }

  private normalizeParticipantEmails(input: unknown): string[] {
    if (!input) return [];
    const normalizeParticipant = (item: any): string => {
      if (typeof item === 'string') return this.normalizeEmail(item);
      if (item && typeof item === 'object') {
        return this.normalizeEmail(item.email || item.name || '');
      }
      return '';
    };

    // Array<string> or Array<{name:string}>
    if (Array.isArray(input)) {
      return Array.from(new Set(input.map(normalizeParticipant).filter(Boolean)));
    }
    // Object map { key: email }
    if (typeof input === 'object') {
      return Array.from(
        new Set(
          Object.values(input as Record<string, unknown>)
            .map(normalizeParticipant)
            .filter(Boolean)
        )
      );
    }
    return [];
  }

  private buildAIInsightsTeamMembers(solution: Solution): AIInsightsTeamMember[] {
    const teamEmails = new Set<string>();
    const addEmail = (value: unknown) => {
      const email = this.normalizeEmail(value);
      if (email) teamEmails.add(email);
    };
    const addCollection = (input: unknown) => {
      if (!input) return;
      if (Array.isArray(input)) {
        input.forEach((item: any) => {
          if (typeof item === 'string') {
            addEmail(item);
            return;
          }
          if (item && typeof item === 'object') {
            addEmail(item.email || item.name);
          }
        });
        return;
      }
      if (typeof input === 'object') {
        Object.values(input as Record<string, unknown>).forEach(addEmail);
      }
    };

    addEmail(solutionOwnerIdentity(solution)?.authorEmail);
    addCollection((solution as any).participants);
    addCollection((solution as any).participantsHolder);
    addCollection((solution as any).teamMembers);

    return Array.from(teamEmails)
      .map((email) => {
        const fromDirectory = this.userDirectory.get(email);
        const user = this.usersByEmail.get(email);
        const first = (user?.firstName || '').trim();
        const last = (user?.lastName || '').trim();
        const name =
          first || last
            ? `${first} ${last}`.trim()
            : fromDirectory?.name || email;
        const avatarUrl =
          (user?.profilePicture?.downloadURL || fromDirectory?.avatarUrl || '').trim();

        return {
          name,
          email,
          ...(avatarUrl ? { avatarUrl } : {}),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private subscribeUnsubscribes() {
    this.afs
      .collection('mailing_unsubscribes', (ref) =>
        ref.orderBy('updatedAt', 'desc').limit(5000)
      )
      .valueChanges({ idField: 'id' })
      .subscribe((rows: any[]) => {
        const list = (rows || []).map((r) => {
          const updatedAt =
            r.updatedAt?.toDate?.() ??
            (r.updatedAt instanceof Date ? r.updatedAt : new Date());
          const email = this.normalizeEmail(r.email);
          return { email, reason: r.reason || '', updatedAt };
        });

        // de-dupe keep most recent
        const latestByEmail = new Map<
          string,
          { email: string; reason?: string; updatedAt: Date }
        >();
        for (const row of list) {
          const prev = latestByEmail.get(row.email);
          if (!prev || prev.updatedAt < row.updatedAt)
            latestByEmail.set(row.email, row);
        }

        this.unsubscribedRows = Array.from(latestByEmail.values()).sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
        );
        this.unsubscribedEmails = this.unsubscribedRows.map((r) => r.email);
        this.unsubSet = new Set(this.unsubscribedEmails);
      });
  }
  get recipientCounts() {
    const basePool =
      this.targetMode === 'all'
        ? this.usersByBotMode
        : this.usersByBotMode.filter(
            (u) => u.email && this.selected.has(this.normalizeEmail(u.email))
          );

    const unsubCount = basePool.filter((u) =>
      this.isUnsubscribed(u.email)
    ).length;
    const finalCount = this.disregardUnsubs
      ? basePool.length
      : basePool.length - unsubCount;

    return {
      baseCount: basePool.length,
      unsubCount,
      finalCount,
    };
  }
  // Build: https://newworld-game.org/unsubscribe?e=<email>
  private unsubscribeUrlFor(email: string): string {
    const base = 'https://newworld-game.org/unsubscribe';
    const norm = this.normalizeEmail(email);
    return `${base}?e=${encodeURIComponent(norm)}`;
  }

  // ===== AI Insights Email Methods =====

  // Compute users who are authors of in-progress solutions
  computeUsersWithInProgressSolutions() {
    const userSolutionsMap = new Map<
      string,
      { user: User; solutions: Solution[] }
    >();

    for (const solution of this.everySolution) {
      // Only include in-progress solutions where user is the author
      if (solution.finished !== 'true' && solution.authorEmail) {
        const normalizedAuthorEmail = solution.authorEmail.trim().toLowerCase();
        const user = this.allUsers.find(
          (u) => u.email?.trim().toLowerCase() === normalizedAuthorEmail
        );

        if (user) {
          if (!userSolutionsMap.has(normalizedAuthorEmail)) {
            userSolutionsMap.set(normalizedAuthorEmail, { user, solutions: [] });
          }
          userSolutionsMap.get(normalizedAuthorEmail)!.solutions.push(solution);
        }
      }
    }

    this.usersWithInProgressSolutions = Array.from(
      userSolutionsMap.values()
    ).sort((a, b) => {
      const nameA = `${a.user.firstName || ''} ${a.user.lastName || ''}`.trim();
      const nameB = `${b.user.firstName || ''} ${b.user.lastName || ''}`.trim();
      return nameA.localeCompare(nameB);
    });

    // Initialize filtered list
    this.filteredAIInsightsUsers = [...this.usersWithInProgressSolutions];
  }

  // Filter users based on search input
  filterAIInsightsUsers() {
    const search = this.aiInsightsUserSearch.toLowerCase().trim();
    if (!search) {
      this.filteredAIInsightsUsers = [...this.usersWithInProgressSolutions];
    } else {
      this.filteredAIInsightsUsers = this.usersWithInProgressSolutions.filter(
        (item) => {
          const firstName = (item.user.firstName || '').toLowerCase();
          const lastName = (item.user.lastName || '').toLowerCase();
          const email = (item.user.email || '').toLowerCase();
          return (
            firstName.includes(search) ||
            lastName.includes(search) ||
            email.includes(search) ||
            `${firstName} ${lastName}`.includes(search)
          );
        }
      );
    }
  }

  // Select a user from the dropdown
  selectAIInsightsUser(item: { user: User; solutions: Solution[] }) {
    this.aiInsightsSelectedUserData = item;
    this.aiInsightsUserSearch = `${item.user.firstName || ''} ${item.user.lastName || ''}`.trim();
    this.showAIInsightsUserDropdown = false;
    this.aiInsightsSelectedSolution = null;
    this.aiInsightsSolutionSearch = '';
    this.filteredAIInsightsSolutions = [...item.solutions];
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Clear user selection
  clearAIInsightsUserSelection() {
    this.aiInsightsSelectedUserData = null;
    this.aiInsightsUserSearch = '';
    this.aiInsightsSelectedSolution = null;
    this.aiInsightsSolutionSearch = '';
    this.filteredAIInsightsUsers = [...this.usersWithInProgressSolutions];
    this.filteredAIInsightsSolutions = [];
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Filter solutions based on search input
  filterAIInsightsSolutions() {
    if (!this.aiInsightsSelectedUserData) return;

    const search = this.aiInsightsSolutionSearch.toLowerCase().trim();
    if (!search) {
      this.filteredAIInsightsSolutions = [
        ...this.aiInsightsSelectedUserData.solutions,
      ];
    } else {
      this.filteredAIInsightsSolutions =
        this.aiInsightsSelectedUserData.solutions.filter((sol) => {
          const title = (sol.title || '').toLowerCase();
          const desc = (sol.description || '').toLowerCase();
          return title.includes(search) || desc.includes(search);
        });
    }
  }

  // Select a solution from the dropdown
  selectAIInsightsSolution(sol: Solution) {
    this.resetBriefPreview();
    this.aiInsightsSelectedSolution = sol;
    this.aiInsightsSolutionSearch = sol.title || 'Untitled Solution';
    this.showAIInsightsSolutionDropdown = false;
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Clear solution selection
  clearAIInsightsSolutionSelection() {
    this.aiInsightsSelectedSolution = null;
    this.aiInsightsSolutionSearch = '';
    if (this.aiInsightsSelectedUserData) {
      this.filteredAIInsightsSolutions = [
        ...this.aiInsightsSelectedUserData.solutions,
      ];
    }
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Called when user selection changes (legacy - keeping for compatibility)
  onAIInsightsUserChange() {
    this.aiInsightsSelectedSolution = null;
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Called when solution selection changes (legacy - keeping for compatibility)
  onAIInsightsSolutionChange() {
    this.aiInsightsSentTo = '';
    this.aiInsightsError = '';
  }

  // Send AI insights email
  async sendAIInsightsEmail(testToSelf = false) {
    if (this.aiInsightsSending) return;
    const user = testToSelf ? this.auth.currentUser : this.aiInsightsSelectedUserData?.user;
    const solution = this.aiInsightsSelectedSolution;
    if (!user?.email || !solution?.solutionId) {
      this.aiInsightsError = 'Select a recipient and a solution to prepare the brief.';
      return;
    }

    const videoSummaryUrl = this.normalizeAIInsightsVideoUrl(this.aiInsightsVideoSummaryUrl);
    if (this.aiInsightsVideoSummaryUrl.trim() && !videoSummaryUrl) {
      this.aiInsightsError =
        'Enter a valid http or https video link, or leave the field blank.';
      return;
    }
    if (!testToSelf && this.hasUnsavedAIInsightsAdditionalLinks()) {
      this.aiInsightsError =
        'Save or clear the additional links before sending.';
      return;
    }
    const additionalLinks = this.aiInsightsSavedAdditionalLinks;

    this.aiInsightsSending = true;
    this.aiInsightsError = '';
    this.aiInsightsSentTo = '';

    try {
      const callable = this.fns.httpsCallable('sendAIInsightsEmail', { timeout: 540000 });
      const result = await firstValueFrom(
        callable({
          ...(testToSelf ? { testToSelf } : { userEmail: user.email, userFirstName: user.firstName || 'there' }),
          solutionId: solution.solutionId,
          solutionTitle: solution.title || 'Untitled Solution',
          solutionDescription: solution.description || '',
          solutionArea: solution.solutionArea || '',
          sdgs: solution.sdgs || [],
          location: this.briefLocation(solution),
          meetLink: solution.meetLink || '',
          solutionImage: solution.image || '',
          videoSummaryUrl,
          additionalLinks,
          teamMembers: this.buildAIInsightsTeamMembers(solution),
        })
      );

      this.aiInsightsLayoutOnly = testToSelf && result.layoutOnly === true;
      this.aiInsightsSentTo = result.recipientEmail || user.email;
    } catch (error: any) {
      console.error('Error sending AI insights email:', error);
      this.aiInsightsError =
        error?.message || 'Failed to send email. Please try again.';
    } finally {
      this.aiInsightsSending = false;
    }
  }

  private solutionDateMs(sol: Solution): number {
    const raw =
      (sol as any).createdAt ??
      (sol as any).creationDate ??
      (sol as any).updatedAt ??
      (sol as any).submissionDate ??
      '';
    if (!raw) return 0;
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw.toDate === 'function') return raw.toDate().getTime();
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private solutionsByParticipant(): Map<string, Solution[]> {
    const map = new Map<string, Solution[]>();
    for (const sol of this.everySolution) {
      const emails = new Set<string>([
        ...this.normalizeParticipantEmails((sol as any).participants),
      ]);
      const owner = this.normalizeEmail(
        solutionOwnerIdentity(sol)?.authorEmail
      );
      if (owner) emails.add(owner);
      emails.forEach((email) => {
        if (!email) return;
        if (!map.has(email)) map.set(email, []);
        map.get(email)!.push(sol);
      });
    }
    return map;
  }

  private pickSolutionForEmail(
    solutions: Solution[],
    criteria: AIInsightsFallbackCriteria
  ): Solution | null {
    if (!solutions.length) return null;
    if (criteria === 'skip') return null;
    const ordered = [...solutions].sort(
      (a, b) => this.solutionDateMs(b) - this.solutionDateMs(a)
    );
    if (criteria === 'random') {
      const idx = Math.floor(Math.random() * ordered.length);
      return ordered[idx] || ordered[0];
    }
    if (criteria === 'second_recent') {
      return ordered[1] || ordered[0];
    }
    return ordered[0];
  }

  private pickBulkSolutionForEmail(
    email: string,
    solutions: Solution[]
  ): {
    solution: Solution | null;
    pickSource: 'user_selected' | 'fallback';
    invalidPreference: boolean;
  } {
    if (!solutions.length) {
      return {
        solution: null,
        pickSource: 'fallback',
        invalidPreference: false,
      };
    }

    if (this.aiInsightsBulkCriteria !== 'user_selected') {
      return {
        solution: this.pickSolutionForEmail(
          solutions,
          this.aiInsightsBulkCriteria
        ),
        pickSource: 'fallback',
        invalidPreference: false,
      };
    }

    const user = this.usersByEmail.get(this.normalizeEmail(email));
    const preferredSolutionId = String(
      (user as any)?.weeklyBriefSolutionId || ''
    ).trim();
    if (preferredSolutionId) {
      const preferred = solutions.find(
        (solution) => solution.solutionId === preferredSolutionId
      );
      if (preferred) {
        return {
          solution: preferred,
          pickSource: 'user_selected',
          invalidPreference: false,
        };
      }
      return {
        solution: this.pickSolutionForEmail(
          solutions,
          this.aiInsightsBulkFallbackCriteria
        ),
        pickSource: 'fallback',
        invalidPreference: true,
      };
    }

    return {
      solution: this.pickSolutionForEmail(
        solutions,
        this.aiInsightsBulkFallbackCriteria
      ),
      pickSource: 'fallback',
      invalidPreference: false,
    };
  }

  // Parse excluded emails from textarea (supports newlines, commas, spaces)
  parseExcludedEmails(): Set<string> {
    const raw = this.aiInsightsBulkExcludeEmails || '';
    const emails = raw
      .split(/[\n,;\s]+/)
      .map(e => e.trim().toLowerCase())
      .filter(e => e.includes('@'));
    return new Set(emails);
  }

  buildBulkAIInsightsList() {
    const map = this.solutionsByParticipant();
    const excludeSet = this.parseExcludedEmails();
    const selections: Array<{
      email: string;
      name: string;
      solution: Solution;
      solutionTitle: string;
      pickSource: 'user_selected' | 'fallback';
    }> = [];
    let noSolutions = 0;
    let unsubscribedSkipped = 0;
    let excludedSkipped = 0;
    let userSelected = 0;
    let fallback = 0;
    let invalidPreference = 0;

    for (const [email, solutions] of map.entries()) {
      const picked = this.pickBulkSolutionForEmail(email, solutions);
      if (!picked.solution || !picked.solution.solutionId) {
        noSolutions += 1;
        continue;
      }
      if (this.isUnsubscribed(email)) {
        unsubscribedSkipped += 1;
        continue;
      }
      if (excludeSet.has(email.toLowerCase())) {
        excludedSkipped += 1;
        continue;
      }
      if (picked.pickSource === 'user_selected') {
        userSelected += 1;
      } else {
        fallback += 1;
      }
      if (picked.invalidPreference) {
        invalidPreference += 1;
      }
      const fromDir = this.userDirectory.get(email);
      selections.push({
        email,
        name: fromDir?.name || email,
        solution: picked.solution,
        solutionTitle: picked.solution.title || 'Untitled Solution',
        pickSource: picked.pickSource,
      });
    }

    selections.sort((a, b) => a.name.localeCompare(b.name));
    this.aiInsightsBulkSelections = selections;
    this.aiInsightsBulkSent = false;
    this.aiInsightsBulkError = '';

      this.aiInsightsBulkStats = {
        totalParticipants: map.size,
        noSolutions,
        unsubscribed: unsubscribedSkipped,
        excluded: excludedSkipped,
        userSelected,
        fallback,
        invalidPreference,
        finalRecipients: selections.length,
      };
  }

  removeBulkRecipient(email: string) {
    const norm = this.normalizeEmail(email);
    this.aiInsightsBulkSelections = this.aiInsightsBulkSelections.filter(
      (item) => item.email !== norm
    );
    this.aiInsightsBulkSent = false;
    this.aiInsightsBulkError = '';
    this.aiInsightsBulkStats = {
      ...this.aiInsightsBulkStats,
      finalRecipients: this.aiInsightsBulkSelections.length,
    };
  }

  async sendBulkAIInsightsEmails() {
    if (this.aiInsightsBulkSending || !this.aiInsightsBulkSelections.length)
      return;
    this.aiInsightsBulkSending = true;
    this.aiInsightsBulkSent = false;
    this.aiInsightsBulkError = '';

    if (this.hasUnsavedAIInsightsVideoUrl()) {
      this.aiInsightsBulkError =
        'Save or clear the weekly video summary link before sending.';
      this.aiInsightsBulkSending = false;
      return;
    }
    if (this.hasUnsavedAIInsightsAdditionalLinks()) {
      this.aiInsightsBulkError =
        'Save or clear the additional links before sending.';
      this.aiInsightsBulkSending = false;
      return;
    }
    const videoSummaryUrl = this.aiInsightsSavedVideoSummaryUrl;
    const additionalLinks = this.aiInsightsSavedAdditionalLinks;

    try {
      const payload = this.aiInsightsBulkSelections.map((item) => {
        const sol = item.solution;
        return {
          userEmail: item.email,
          userFirstName: item.name.split(' ')[0] || 'there',
          solutionId: sol.solutionId,
          solutionTitle: sol.title || 'Untitled Solution',
          solutionDescription: sol.description || '',
          solutionArea: sol.solutionArea || '',
          sdgs: sol.sdgs || [],
          location: this.briefLocation(sol),
          meetLink: sol.meetLink || '',
          solutionImage: sol.image || '',
          videoSummaryUrl,
          additionalLinks,
        };
      });

      const bulkCallable = this.fns.httpsCallable('startAIInsightsBulkJob');
      const response: any = await firstValueFrom(
        bulkCallable({
          recipients: payload,
          concurrency: 4,
        })
      );

      if (response?.jobId) {
        this.aiInsightsBulkSent = true;
      } else if (response?.error) {
        this.aiInsightsBulkError = response.error;
      }
    } finally {
      this.aiInsightsBulkSending = false;
    }
  }

  private subscribeAIInsightsLogs() {
    this.afs
      .collection('ai_insights_send_logs', (ref) =>
        ref.orderBy('sentAt', 'desc').limit(200)
      )
      .valueChanges({ idField: 'id' })
      .subscribe((rows: any[]) => {
        this.aiInsightsSendLogs = rows || [];
      });
  }

  deleteAIInsightsLog(id: string) {
    if (!id) return;
    this.afs.doc(`ai_insights_send_logs/${id}`).delete();
  }

  isLogStale(log: any): boolean {
    if (log.status !== 'processing') return false;
    const sentAt = log.sentAt?.toDate?.() || (log.sentAt instanceof Date ? log.sentAt : new Date(log.sentAt || ''));
    if (!sentAt || isNaN(sentAt.getTime())) return false;
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    return sentAt.getTime() < oneHourAgo;
  }

  async markLogAsCompleted(log: any) {
    if (!log?.id) return;

    this.fixingStatusLogId = log.id;
    this.fixStatusError = '';

    try {
      const logRecipientCount = log.recipients?.length || log.total || 0;
      const currentSuccess = log.successCount || 0;
      const currentFailure = log.failureCount || 0;
      const unsent = logRecipientCount - currentSuccess - currentFailure;

      // Determine status based on what we know
      let status = 'incomplete';
      if (currentSuccess === logRecipientCount) {
        status = 'completed';
      } else if (currentSuccess === 0 && currentFailure === 0) {
        status = 'failed'; // Nothing was processed
      } else if (unsent === 0 && currentFailure > 0) {
        status = 'completed_with_errors';
      }

      const updateData: any = {
        status,
        successCount: currentSuccess,
        failureCount: currentFailure,
        unsent: unsent > 0 ? unsent : 0,
      };

      console.log('Fixing log status:', log.id, updateData);
      await this.afs.doc(`ai_insights_send_logs/${log.id}`).update(updateData);
      console.log('Log status fixed successfully');
    } catch (error: any) {
      console.error('Failed to fix status:', error);
      this.fixStatusError = error?.message || 'Failed to update status';
    } finally {
      this.fixingStatusLogId = null;
    }
  }

  // Get list of emails that need to be resent (failed + unsent)
  getUnsentRecipients(log: any): any[] {
    if (!log?.recipients?.length) return [];

    // Discovery must be matched again by the scheduler. A manual project
    // retry would give a non-member the team version of the email.
    const recipients = log.recipients.filter((r: any) => !r.discovery);
    const successCount = log.successCount || 0;

    // If no emails succeeded, all need to be resent
    if (successCount === 0) {
      return recipients;
    }

    // Use the successfulEmails array to find who still needs to receive the email
    const successfulEmails = new Set(
      (log.successfulEmails || []).map((e: string) => e.toLowerCase())
    );

    // Return recipients that are NOT in the successful list
    // This includes both failed emails and emails that were never attempted (timeout)
    return recipients.filter(
      (r: any) => !successfulEmails.has((r.email || '').toLowerCase())
    );
  }

  retryingSend = false;
  retryError = '';

  // Fix Status button states
  fixingStatusLogId: string | null = null;
  fixStatusError = '';
  manualFixLogId: string | null = null;
  manualSuccessCount: number = 0;

  openManualFix(log: any) {
    this.manualFixLogId = log.id;
    this.manualSuccessCount = log.successCount || 0;
  }

  closeManualFix() {
    this.manualFixLogId = null;
    this.manualSuccessCount = 0;
  }

  async applyManualFix(log: any) {
    if (!log?.id) return;

    this.fixingStatusLogId = log.id;
    try {
      const logRecipientCount = log.recipients?.length || log.total || 0;
      const successCount = this.manualSuccessCount;
      const unsent = logRecipientCount - successCount;

      await this.afs.doc(`ai_insights_send_logs/${log.id}`).update({
        status: unsent > 0 ? 'incomplete' : 'completed',
        successCount,
        failureCount: 0,
        unsent: unsent > 0 ? unsent : 0,
      });
      this.closeManualFix();
    } catch (error: any) {
      console.error('Failed to apply manual fix:', error);
      this.fixStatusError = error?.message || 'Failed to update';
    } finally {
      this.fixingStatusLogId = null;
    }
  }

  private briefLocation(solution: any): string {
    return String(solution?.targetLocation || solution?.launchLocation ||
      [solution?.city || solution?.locationCity, solution?.region || solution?.state || solution?.locationRegion,
        solution?.country || solution?.locationCountry].filter(Boolean).join(', ') || solution?.location || '');
  }

  async retryFailedEmails(log: any) {
    const unsent = this.getUnsentRecipients(log);
    if (!unsent.length) {
      this.retryError = 'No failed emails to retry';
      return;
    }

    this.retryingSend = true;
    this.retryError = '';

    try {
      // Build the payload for bulk send
      const recipients = unsent.map((r: any) => {
        // Find the full user data
        const userData = this.usersWithInProgressSolutions.find(
          u => u.user.email?.toLowerCase() === r.email?.toLowerCase()
        );
        const solution = this.everySolution.find(s => s.solutionId === r.solutionId);

        return {
          userEmail: r.email,
          userFirstName: userData?.user?.firstName || r.email?.split('@')[0] || 'Changemaker',
          solutionId: r.solutionId,
          solutionTitle: r.solutionTitle,
          solutionDescription: solution?.description || '',
          solutionArea: solution?.solutionArea || '',
          sdgs: solution?.sdgs || [],
          location: this.briefLocation(solution),
          meetLink: solution?.meetLink || '',
          solutionImage: solution?.image || '',
        };
      });

      const startBulkJob = this.fns.httpsCallable('startAIInsightsBulkJob');
      await firstValueFrom(startBulkJob({ recipients, concurrency: 4 }));

      // Mark the old log as retried
      await this.afs.doc(`ai_insights_send_logs/${log.id}`).update({
        status: 'retried',
        retriedAt: new Date(),
      });

    } catch (error: any) {
      console.error('Retry failed:', error);
      this.retryError = error?.message || 'Failed to start retry job';
    } finally {
      this.retryingSend = false;
    }
  }

  formatLogTimestamp(ts: any): string {
    const d =
      ts?.toDate?.() || (ts instanceof Date ? ts : new Date(ts || ''));
    if (!d || isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
}
