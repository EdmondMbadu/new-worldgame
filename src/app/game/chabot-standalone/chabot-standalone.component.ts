import { ChangeDetectorRef, Component, HostListener, ViewChild } from '@angular/core';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { ChatbotComponent } from 'src/app/components/chatbot/chatbot.component';
import { NavbarComponent } from 'src/app/components/navbar/navbar.component';
import { DataService } from 'src/app/services/data.service';
import { AuthService } from 'src/app/services/auth.service';
import {
  ChatContextService,
  ChatPageHandoff,
} from 'src/app/services/chat-context.service';
import { ChatSessionService } from 'src/app/services/chat-session.service';

@Component({
    selector: 'app-chabot-standalone',
    templateUrl: './chabot-standalone.component.html',
    styleUrls: ['./chabot-standalone.component.css'],
    standalone: false
})
export class ChabotStandaloneComponent extends ChatbotComponent {
  /* ── UI flags ─────────────────────────────────────────────── */
  isDark = false;
  cameFromWidget = false;
  @ViewChild(NavbarComponent) navbar?: NavbarComponent;

  get signedIn(): boolean {
    const user = this.auth.currentUser;
    return !!user?.uid && user.uid !== 'guest' && !!user.email?.trim();
  }

  isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  returnTo = '';
  isWideLayout =
    typeof window === 'undefined' ? true : window.innerWidth > 880;
  generalSidebarExpanded = true;
  private restoredHandoff: ChatPageHandoff | null = null;

  constructor(
    afs: AngularFirestore,
    auth: AuthService,
    cd: ChangeDetectorRef,
    storage: AngularFireStorage,
    router: Router, // keep for goBack()
    private readonly route: ActivatedRoute,
    chatContext: ChatContextService,
    translate: TranslateService,
    chatSession: ChatSessionService,
    private readonly themes: DataService
  ) {
    /* 1 ▪ real user present? */
    super(afs, ensureUser(auth), cd, storage, router, chatContext, translate, chatSession); // <— now safe

    /* 2 ▪ origin */
    this.cameFromWidget = route.snapshot.queryParamMap.get('from') === 'widget';
  }

  override ngOnInit(): void {
    const solutionId = this.route.snapshot.queryParamMap.get('solution');
    this.restoredHandoff = this.cameFromWidget
      ? this.chatContext.getFullPageHandoff(solutionId)
      : null;

    const requestedAvatarId =
      this.restoredHandoff?.avatarId ||
      this.route.snapshot.queryParamMap.get('avatar');
    const requestedAvatar = this.aiAvatars.find(
      (avatar) => avatar.id === requestedAvatarId
    );

    if (requestedAvatar) {
      this.selectedAi = requestedAvatar;
      this.collectionPath = `users/${this.auth.currentUser.uid}/${requestedAvatar.collectionKey}`;
    }

    if (this.restoredHandoff) {
      const handoff = this.restoredHandoff;
      if (handoff.context) {
        this.chatContext.setContext(handoff.context);
      }

      this.responses = handoff.messages.map((message) => ({
        ...message,
        insertable: false,
      }));
      this.prompt = handoff.draft || '';
      if (handoff.isThinking) {
        this.uiPhase = 'thinking';
        this.thinkingLabel = handoff.thinkingLabel || 'Continuing your response';
      }
    }

    this.returnTo = this.resolveReturnDestination(solutionId);
    this.isDark = document.documentElement.classList.contains('dark');

    super.ngOnInit();

    const requestedSessionId =
      this.route.snapshot.queryParamMap.get('session') ||
      this.restoredHandoff?.sessionId;
    if (requestedSessionId) {
      this.loadSession(requestedSessionId, this.responses);
    }
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    if (this.restoredHandoff?.context) {
      this.chatContext.clearContext();
    }
  }

  readonly starterPrompts = [
    { icon: 'leaf', question: 'How can my city waste less food?' },
    { icon: 'people', question: 'How do I recruit local volunteers?' },
    { icon: 'signal', question: 'How can rural schools get online?' },
    { icon: 'sun', question: 'Could solar power run a clinic?' },
  ];

  readonly solutionPrompts = [
    { icon: 'leaf', question: 'What could make this solution simpler?' },
    { icon: 'people', question: 'Who should we invite to the team?' },
    { icon: 'signal', question: 'How could we measure our impact?' },
    { icon: 'sun', question: 'What could we test this week?' },
  ];

  selectStarter(question: string, input: HTMLTextAreaElement): void {
    this.prompt = question;
    input.focus();
  }

  handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) void this.submitPrompt();
  }

  toggleGeneralSidebar(): void {
    this.generalSidebarExpanded = !this.generalSidebarExpanded;
  }

  @HostListener('window:resize')
  syncResponsiveLayout(): void {
    this.isWideLayout = window.innerWidth > 880;
    this.isMobile = window.innerWidth < 640;
  }

  /* ── Navigation back to bubble ────────────────────────────── */
  goBack(): void {
    if (this.returnTo) {
      void this.router.navigateByUrl(this.returnTo);
      return;
    }

    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }

    void this.router.navigate(['/']);
  }

  /* ── Dark / light toggle ──────────────────────────────────── */
  toggleTheme(): void {
    this.isDark = !this.isDark;
    this.themes.setTheme(this.isDark ? 'dark' : 'light');
  }

  private resolveReturnDestination(solutionId: string | null): string {
    const requestedReturn =
      this.route.snapshot.queryParamMap.get('returnTo') ||
      this.restoredHandoff?.returnTo ||
      '';

    if (
      requestedReturn.startsWith('/') &&
      !requestedReturn.startsWith('//') &&
      !requestedReturn.startsWith('/ask-bucky')
    ) {
      return requestedReturn;
    }

    return solutionId ? `/playground-steps/${solutionId}` : '';
  }
}

/* ------------------------------------------------------------------
   Helper: if AuthService has no user yet, inject a one-field guest
-------------------------------------------------------------------*/
function ensureUser(auth: AuthService) {
  if (!auth.currentUser) {
    auth.currentUser = { uid: 'guest' } as any;
  }
  return auth;
}
