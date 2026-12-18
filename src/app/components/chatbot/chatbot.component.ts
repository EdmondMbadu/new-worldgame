import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {
  AngularFirestore,
  AngularFirestoreDocument,
} from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
import { ChatContextService, PlaygroundContext, PlaygroundQuestion } from 'src/app/services/chat-context.service';
import {
  buildChatScopeKey,
  ChatScopeType,
  ChatSessionService,
  ChatSessionRecord,
} from 'src/app/services/chat-session.service';
import { isImageGenerationRequest } from './image-request.util';
import {
  LibrarySource,
  libraryTextForEditor,
  protectLibraryCitations,
  sanitizeLibrarySources,
} from 'src/app/utils/library-citations';

export interface Source {
  title: string;
  url: string;
}

/** Tells the server this client shows Solutions Library citations as numbered links. */
const LIBRARY_CHIPS_FEATURE = 'library-chips';

export interface DisplayMessage {
  text?: string;
  src?: string;
  link?: { text?: string; url?: string };
  type: 'PROMPT' | 'RESPONSE' | 'IMAGE' | 'ATTACHMENT';
  streaming?: boolean;
  insertable?: boolean;  // Can this response be inserted into a playground box?
  sources?: Source[];  // Sources/citations for the response
  librarySources?: LibrarySource[];  // Solutions Library entries cited as [L1], [L2]…
  imageDocId?: string;  // Reference to the chatbot-images collection document
  imagePrompt?: string;  // The prompt that generated this image (for download filename)
}

export interface AiAvatar {
  id: string;
  name: string;
  shortName?: string;
  avatarPath: string;
  collectionKey: string;
  intro: string;
  group: 'colleague' | 'elder';
}

type UiPhase = 'idle' | 'thinking' | 'error';

interface PendingPreview {
  file: File;
  mime: string;
  uploading: boolean;
  path?: string;
  url?: string;
}

interface AvatarIntroVideo {
  title: string;
  url: string;
}

interface ChatScope {
  scopeType: ChatScopeType;
  scopeId: string | null;
  scopeKey: string;
  autoRestore: boolean;
}

@Component({
    selector: 'app-chatbot',
    templateUrl: './chatbot.component.html',
    styleUrls: ['./chatbot.component.css'],
    standalone: false
})
export class ChatbotComponent implements OnInit, OnDestroy {
  @ViewChild('introVideoPlayer')
  private introVideoPlayer?: ElementRef<HTMLVideoElement>;

  showBot = false;
  isEnlarged = false;
  isFullScreen = false;
  imagePreview: { src: string; promptText?: string } | null = null;
  copyButtonText = 'Copy';
  private attachment: { url: string; mime: string } | null = null;
  MAX_SIZE = 10 * 1024 * 1024;

  singleCopyStates: string[] = [];

  user: User = {};
  profilePicturePath = '';

  status = '';
  errorMsg = '';
  prompt = '';

  previews: PendingPreview[] = [];
  uploading = false;

  collectionPath: string;

  // AI Avatar Selection
  showAiSelector = false;
  selectedAi: AiAvatar;
  selectedAiIntroVideo: AvatarIntroVideo | null = null;
  showIntroVideoModal = false;
  private introVideoSub?: Subscription;
  private readonly aiSelectionStorageKey = 'nwg_selected_ai';
  
  // Context Integration
  playgroundContext: PlaygroundContext | null = null;
  private contextSub?: Subscription;
  private insertCompleteSub?: Subscription;
  
  // Insert UI State
  showInsertMenu: number | null = null;  // Index of message showing insert menu
  insertingTo: string | null = null;     // Key of question being inserted to
  insertSuccess: string | null = null;   // Shows success message for question key

  // Session Persistence State
  currentSessionId: string | null = null;
  sessions: ChatSessionRecord[] = [];
  showHistoryPanel = false;
  private sessionsSub?: Subscription;
  private messagesSub?: Subscription;
  isLoadingHistory = false;
  isLoadingSession = false;
  private activeScope: ChatScope = {
    scopeType: 'GLOBAL',
    scopeId: null,
    scopeKey: buildChatScopeKey('GLOBAL', null),
    autoRestore: false,
  };
  private shouldAutoRestoreHistory = false;

  aiAvatars: AiAvatar[] = [
    {
      id: 'bucky',
      name: 'Buckminster Fuller',
      shortName: 'Bucky',
      avatarPath: 'assets/img/fuller.jpg',
      collectionKey: 'discussions',
      intro: "Visionary architect, systems theorist, and inventor. Let's solve world problems together.",
      group: 'elder',
    },
    {
      id: 'zara',
      name: 'Zara Nkosi',
      avatarPath: 'assets/img/zara-agent.png',
      collectionKey: 'zara',
      intro: 'Development specialist focused on poverty reduction and quality education.',
      group: 'colleague',
    },
    {
      id: 'arjun',
      name: 'Arjun Patel',
      avatarPath: 'assets/img/arjun-agent.png',
      collectionKey: 'arjun',
      intro: 'Infrastructure expert specializing in sustainable cities and clean water.',
      group: 'colleague',
    },
    {
      id: 'sofia',
      name: 'Sofia Morales',
      avatarPath: 'assets/img/sofia-agent.png',
      collectionKey: 'sofia',
      intro: 'Climate action advocate working on gender equality and peace.',
      group: 'colleague',
    },
    {
      id: 'li',
      name: 'Li Wei',
      avatarPath: 'assets/img/li-agent.png',
      collectionKey: 'li',
      intro: 'Innovation specialist in sustainable agriculture and smart cities.',
      group: 'colleague',
    },
    {
      id: 'amina',
      name: 'Amina Al-Sayed',
      avatarPath: 'assets/img/amina-agent.png',
      collectionKey: 'amina',
      intro: 'Human rights expert focusing on equality and climate resilience.',
      group: 'colleague',
    },
    {
      id: 'elena',
      name: 'Elena Volkov',
      avatarPath: 'assets/img/elena-agent.png',
      collectionKey: 'elena',
      intro: 'Health and energy systems researcher promoting sustainable partnerships.',
      group: 'colleague',
    },
    {
      id: 'tane',
      name: 'Tane Kahu',
      avatarPath: 'assets/img/tane-agent.png',
      collectionKey: 'tane',
      intro: 'Environmental guardian protecting life below water and on land.',
      group: 'colleague',
    },
    {
      id: 'dr-logos',
      name: 'Dr. Logos',
      avatarPath: 'assets/img/logos.png',
      collectionKey: 'business',
      intro:
        'Dr. Logos - Impact & Systems Design Coach. Dr. Logos is an AI mentor specialized in impact-driven design, systems thinking, and Theory of Change. She helps students and practitioners transform ideas into credible, context-grounded solutions by clarifying problems, mapping stakeholders, and connecting actions to measurable outcomes. Guided by the Impact Business Model Canvas and logic models, Dr. Logos challenges vague thinking, surfaces assumptions, and supports the design of solutions that are both operationally viable and socially meaningful.',
      group: 'colleague',
    },
    {
      id: 'marie',
      name: 'Marie Curie',
      avatarPath: 'assets/img/marie-curie.jpg',
      collectionKey: 'marie',
      intro: 'Pioneer in physics and chemistry, advocate for scientific discovery.',
      group: 'elder',
    },
    {
      id: 'rachel',
      name: 'Rachel Carson',
      avatarPath: 'assets/img/rachel-carlson.jpeg',
      collectionKey: 'rachel',
      intro: 'Environmental scientist and conservationist who sparked the ecology movement.',
      group: 'elder',
    },
    {
      id: 'albert',
      name: 'Albert Einstein',
      avatarPath: 'assets/img/albert.png',
      collectionKey: 'albert',
      intro: 'Theoretical physicist and humanitarian, exploring the universe and peace.',
      group: 'elder',
    },
    {
      id: 'nelson',
      name: 'Nelson Mandela',
      avatarPath: 'assets/img/mandela.png',
      collectionKey: 'nelson',
      intro: 'Champion of freedom, equality, and reconciliation.',
      group: 'elder',
    },
    {
      id: 'gandhi',
      name: 'Mahatma Gandhi',
      avatarPath: 'assets/img/gandhi.jpg',
      collectionKey: 'gandhi',
      intro: 'Leader of nonviolent resistance and advocate for peace and justice.',
      group: 'elder',
    },
  ];

  private readonly logosTrustedSources: Source[] = [
    { title: 'City of Philadelphia (official)', url: 'https://www.phila.gov/' },
    {
      title: 'Philadelphia Housing Authority',
      url: 'https://www.pha.phila.gov/',
    },
    {
      title: 'Pennsylvania Housing Finance Agency (PHFA)',
      url: 'https://www.phfa.org/',
    },
    {
      title: 'Philadelphia Housing Development Corporation (PHDC)',
      url: 'https://www.phdc.phila.gov/',
    },
    {
      title: 'HUD (U.S. Department of Housing and Urban Development)',
      url: 'https://www.hud.gov/',
    },
  ];

  introMessage: DisplayMessage = {
    text: '',
    link: { text: 'here.', url: '/blogs/nwg-ai' },
    type: 'RESPONSE',
  };

  responses: DisplayMessage[] = [];

  constructor(
    private afs: AngularFirestore,
    public auth: AuthService,
    private cdRef: ChangeDetectorRef,
    private storage: AngularFireStorage,
    public router: Router,
    public chatContext: ChatContextService,
    private translate: TranslateService,
    private chatSession: ChatSessionService
  ) {
    this.user = this.auth.currentUser || {};
    this.selectedAi = this.getInitialAiSelection();
    this.collectionPath = this.chatCollectionPath(this.selectedAi);
    this.updateIntroMessage();
  }

  uiPhase: UiPhase = 'idle';
  thinkingLabel = 'Thinking';
  isGeneratingImage = false;
  private thinkingTimer?: any;
  private thinkingPhrases = ['Thinking'];
  private imageThinkingPhrases = ['Creating image', 'Generating visual', 'Rendering'];
  private thinkingIndex = 0;

  ngOnDestroy(): void {
    this.stopThinking();
    this.introVideoSub?.unsubscribe();
    this.contextSub?.unsubscribe();
    this.insertCompleteSub?.unsubscribe();
    this.sessionsSub?.unsubscribe();
    this.messagesSub?.unsubscribe();
    document.body.style.overflow = '';
  }

  ngOnInit(): void {
    this.watchSelectedAiIntroVideo();

    if (this.user?.profilePicture?.path) {
      this.profilePicturePath = this.user.profilePicture.downloadURL!;
    }

    this.activeScope = this.buildScope(this.chatContext.getContext());
    this.shouldAutoRestoreHistory = this.activeScope.autoRestore;
    this.loadSessionsForCurrentAvatar();

    // Subscribe to playground context
    this.contextSub = this.chatContext.context$.subscribe(ctx => {
      const nextScope = this.buildScope(ctx);
      const scopeChanged = nextScope.scopeKey !== this.activeScope.scopeKey;

      this.playgroundContext = ctx;
      this.activeScope = nextScope;
      this.updateIntroMessage();

      if (scopeChanged) {
        this.handleScopeChange();
      }

      this.cdRef.detectChanges();
    });
    
    // Subscribe to insert completion events
    this.insertCompleteSub = this.chatContext.insertComplete$.subscribe(result => {
      this.insertingTo = null;
      if (result.success) {
        this.insertSuccess = result.questionKey;
        setTimeout(() => {
          this.insertSuccess = null;
          this.cdRef.detectChanges();
        }, 2000);
      }
      this.cdRef.detectChanges();
    });
  }

  private updateIntroMessage(): void {
    let intro = `I'm ${this.selectedAi.name}. ${this.selectedAi.intro}`;
    
    // Add context-aware intro if in playground
    if (this.playgroundContext) {
      intro = `I'm ${this.selectedAi.name}, helping you with "${this.playgroundContext.solutionTitle}". `;
      intro += `You're on ${this.playgroundContext.currentStepName}. `;
      intro += `Ask me anything about this step or your solution! To learn more about how to interact with me see `;
    } else {
      intro += ' To learn how to interact with me efficiently see ';
    }
    
    this.introMessage.text = intro;
  }

  // Check if we're in playground context
  get hasContext(): boolean {
    return this.playgroundContext !== null;
  }

  // Get available questions for insertion
  get availableQuestions(): PlaygroundQuestion[] {
    return this.playgroundContext?.questions || [];
  }

  get historyScopeLabel(): string {
    if (this.activeScope.scopeType === 'SOLUTION') {
      return 'Showing conversations for this solution';
    }

    return 'Showing general conversations only';
  }

  selectAi(ai: AiAvatar): void {
    if (this.selectedAi.id === ai.id) {
      this.showAiSelector = false;
      return;
    }
    
    this.selectedAi = ai;
    this.closeIntroVideo();
    this.watchSelectedAiIntroVideo();
    this.persistAiSelection(ai);
    this.collectionPath = this.chatCollectionPath(ai);
    this.updateIntroMessage();
    this.responses = [];
    this.currentSessionId = null;
    this.sessions = [];
    this.shouldAutoRestoreHistory = this.activeScope.autoRestore;
    this.showAiSelector = false;
    
    // Load sessions for the new avatar
    this.loadSessionsForCurrentAvatar();
    this.cdRef.detectChanges();
  }

  toggleAiSelector(): void {
    this.showAiSelector = !this.showAiSelector;
  }

  openIntroVideo(): void {
    if (!this.selectedAiIntroVideo) return;

    this.showAiSelector = false;
    this.showHistoryPanel = false;
    this.showIntroVideoModal = true;
    document.body.style.overflow = 'hidden';

    this.cdRef.detectChanges();
    const player = this.introVideoPlayer?.nativeElement;
    if (player) {
      player.currentTime = 0;
      void player.play().catch(() => {
        // Native controls remain available if the browser blocks autoplay.
      });
    }
  }

  closeIntroVideo(): void {
    this.introVideoPlayer?.nativeElement.pause();
    this.showIntroVideoModal = false;
    document.body.style.overflow = '';
  }

  @HostListener('document:keydown.escape')
  closeOverlayOnEscape(): void {
    if (this.imagePreview) {
      this.closeImagePreview();
      return;
    }

    if (this.showIntroVideoModal) this.closeIntroVideo();
  }

  private watchSelectedAiIntroVideo(): void {
    this.introVideoSub?.unsubscribe();
    this.selectedAiIntroVideo = null;

    const slug = this.selectedAi.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    this.introVideoSub = this.afs
      .doc<AvatarIntroVideo>(`avatar_intro_videos/${slug}`)
      .valueChanges()
      .subscribe({
        next: (video) => {
          this.selectedAiIntroVideo = video || null;
          if (!video) this.closeIntroVideo();
          this.cdRef.detectChanges();
        },
        error: (error) => {
          console.warn(`Could not load intro video for ${this.selectedAi.name}`, error);
          this.selectedAiIntroVideo = null;
          this.closeIntroVideo();
          this.cdRef.detectChanges();
        },
      });
  }

  // =========== Session Management Methods ===========
  
  /**
   * Load all sessions for the current avatar and restore the most recent one
   */
  private loadSessionsForCurrentAvatar(): void {
    this.sessionsSub?.unsubscribe();
    this.messagesSub?.unsubscribe();
    
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    
    this.isLoadingHistory = true;
    this.sessionsSub = this.chatSession
      .listSessionsForAvatar(uid, this.selectedAi.id, {
        scopeType: this.activeScope.scopeType,
        scopeId: this.activeScope.scopeId,
      })
      .subscribe({
        next: (sessions) => {
          this.sessions = sessions;
          this.isLoadingHistory = false;

          const shouldAutoRestore = this.shouldAutoRestoreHistory;
          this.shouldAutoRestoreHistory = false;

          if (
            shouldAutoRestore &&
            !this.currentSessionId &&
            sessions.length > 0 &&
            this.responses.length === 0
          ) {
            this.loadSession(sessions[0].id);
          }
          
          this.cdRef.detectChanges();
        },
        error: (err) => {
          console.error('Error loading sessions:', err);
          this.isLoadingHistory = false;
          this.cdRef.detectChanges();
        }
      });
  }

  /**
   * Load a specific session's messages
   */
  loadSession(
    sessionId: string,
    optimisticMessages: DisplayMessage[] = []
  ): void {
    this.messagesSub?.unsubscribe();
    
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    
    this.isLoadingSession = true;
    this.currentSessionId = sessionId;
    this.showHistoryPanel = false;
    
    this.messagesSub = this.chatSession
      .observeMessages(uid, sessionId)
      .subscribe({
        next: (messages) => {
          // Convert ChatMessageRecord to DisplayMessage (including sources and images)
          const restoredMessages = messages.map(msg => {
            if (msg.type === 'IMAGE') {
              // Restore image message
              return {
                src: msg.imageUrl,
                type: 'IMAGE' as const,
                imageDocId: msg.imageDocId || undefined,
                imagePrompt: msg.imagePrompt || undefined,
              };
            }
            // Text message (PROMPT or RESPONSE)
            return {
              text: msg.text,
              type: msg.type as 'PROMPT' | 'RESPONSE',
              sources: this.sanitizeSources(msg.sources || undefined),
              librarySources: sanitizeLibrarySources(msg.librarySources),
              insertable: this.hasContext && msg.type === 'RESPONSE',
            };
          });
          const transientAttachments = optimisticMessages.filter(
            (message) => message.type === 'ATTACHMENT'
          );
          const optimisticPersistedMessages = optimisticMessages.filter(
            (message) => message.type !== 'ATTACHMENT'
          );
          const serverHasCaughtUp =
            restoredMessages.length >= optimisticPersistedMessages.length;
          const optimisticAnswerCount = optimisticPersistedMessages.filter(
            (message) =>
              message.type === 'RESPONSE' || message.type === 'IMAGE'
          ).length;
          const restoredAnswerCount = restoredMessages.filter(
            (message) =>
              message.type === 'RESPONSE' || message.type === 'IMAGE'
          ).length;
          const pendingAnswerHasArrived =
            this.uiPhase !== 'thinking' ||
            restoredAnswerCount > optimisticAnswerCount;

          const base =
            optimisticMessages.length > 0 && !serverHasCaughtUp
              ? optimisticMessages
              : [...restoredMessages, ...transientAttachments];
          // A reply still streaming in is not saved yet; keep it on screen.
          const liveReplies = this.responses.filter(
            (message) =>
              message.type === 'RESPONSE' &&
              message.streaming &&
              !base.includes(message)
          );
          this.responses = [...base, ...liveReplies];

          if (
            serverHasCaughtUp &&
            pendingAnswerHasArrived &&
            this.uiPhase === 'thinking'
          ) {
            this.stopThinking();
            this.status = '';
          }
          this.isLoadingSession = false;
          this.cdRef.detectChanges();
          setTimeout(() => this.scrollToBottom('auto'), 0);
        },
        error: (err) => {
          console.error('Error loading messages:', err);
          this.isLoadingSession = false;
          this.cdRef.detectChanges();
        }
      });
  }

  /**
   * Start a new conversation
   */
  startNewConversation(): void {
    this.messagesSub?.unsubscribe();
    this.currentSessionId = null;
    this.responses = [];
    this.shouldAutoRestoreHistory = false;
    this.showHistoryPanel = false;
    this.updateIntroMessage();
    this.cdRef.detectChanges();
  }

  /**
   * Toggle the history panel
   */
  toggleHistoryPanel(): void {
    this.showHistoryPanel = !this.showHistoryPanel;
    this.showAiSelector = false; // Close AI selector if open
  }

  /**
   * Delete a session from history
   */
  async deleteSessionFromHistory(sessionId: string, event: Event): Promise<void> {
    event.stopPropagation();
    
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    
    try {
      await this.chatSession.deleteSession(uid, sessionId);
      
      // If we deleted the current session, start a new one
      if (this.currentSessionId === sessionId) {
        this.startNewConversation();
      }
    } catch (err) {
      console.error('Error deleting session:', err);
    }
  }

  /**
   * Generate a title from the first message
   */
  private generateSessionTitle(firstMessage: string): string {
    if (!firstMessage) return 'New conversation';
    
    // Clean up the message
    const cleaned = firstMessage.replace(/\s+/g, ' ').trim();
    
    // Take first sentence or first ~50 chars
    const firstSentenceMatch = cleaned.match(/^[^.!?]+[.!?]?/);
    let title = firstSentenceMatch ? firstSentenceMatch[0] : cleaned;
    
    // Truncate if too long
    if (title.length > 50) {
      title = title.slice(0, 47) + '...';
    }
    
    return title || 'New conversation';
  }

  /**
   * Format session date for display
   */
  formatSessionDate(timestamp: number | undefined): string {
    if (!timestamp) return '';
    
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) {
      return 'Today';
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else {
      return date.toLocaleDateString();
    }
  }

  /**
   * Get the current session's title
   */
  get currentSessionTitle(): string {
    if (!this.currentSessionId) return 'New conversation';
    const session = this.sessions.find(s => s.id === this.currentSessionId);
    return session?.title || 'Conversation';
  }

  get colleagueAvatars(): AiAvatar[] {
    return this.aiAvatars.filter(a => a.group === 'colleague');
  }

  get elderAvatars(): AiAvatar[] {
    return this.aiAvatars.filter(a => a.group === 'elder');
  }

  getDisplayName(ai: AiAvatar): string {
    return ai.shortName || ai.name.split(' ')[0];
  }

  private getInitialAiSelection(): AiAvatar {
    const savedId = this.getSavedAiId();
    return this.aiAvatars.find((ai) => ai.id === savedId) || this.aiAvatars[0];
  }

  private getSavedAiId(): string | null {
    try {
      const uid = this.auth?.currentUser?.uid || 'guest';
      return localStorage.getItem(`${this.aiSelectionStorageKey}_${uid}`);
    } catch {
      return null;
    }
  }

  private persistAiSelection(ai: AiAvatar): void {
    try {
      const uid = this.auth?.currentUser?.uid || 'guest';
      localStorage.setItem(`${this.aiSelectionStorageKey}_${uid}`, ai.id);
    } catch {
      // Ignore storage failures (e.g., blocked storage)
    }
  }

  private chatCollectionPath(ai: AiAvatar): string {
    const uid = this.auth?.currentUser?.uid;
    return uid ? `users/${uid}/${ai.collectionKey}` : '';
  }

  openFullPage(): void {
    this.closeIntroVideo();
    const context = this.playgroundContext || this.chatContext.getContext();
    const solutionId = context?.solutionId || this.getSolutionIdFromRoute();
    const returnTo = this.router.url;

    this.chatContext.saveFullPageHandoff({
      context,
      sessionId: this.currentSessionId,
      avatarId: this.selectedAi.id,
      returnTo,
      draft: this.prompt,
      messages: this.responses.map((message) => ({
        text: message.text,
        src: message.src,
        type: message.type,
        sources: message.sources,
        librarySources: message.librarySources,
        imageDocId: message.imageDocId,
        imagePrompt: message.imagePrompt,
      })),
      isThinking: this.uiPhase === 'thinking' || !!this.status,
      thinkingLabel: this.thinkingLabel || this.status || 'Thinking',
    });

    this.showBot = false;
    this.router.navigate(['/ask-bucky'], {
      queryParams: {
        from: 'widget',
        solution: solutionId || undefined,
        session: this.currentSessionId || undefined,
        avatar: this.selectedAi.id,
        returnTo,
      },
    });
  }

  toggleBot() {
    if (this.showBot) this.closeIntroVideo();
    this.showBot = !this.showBot;
    if (this.showBot) {
      this.showAiSelector = false;
    }
  }

  openBot() {
    if (!this.showBot) {
      this.showBot = true;
    }
    this.showAiSelector = false;
  }

  toggleInsertMenu(index: number): void {
    if (this.showInsertMenu === index) {
      this.showInsertMenu = null;
    } else {
      this.showInsertMenu = index;
    }
  }

  insertToQuestion(
    questionKey: string,
    content: string,
    librarySources?: LibrarySource[]
  ): void {
    // Library citations become [1]-style numbers with the entries listed as
    // links; then markdown is converted for the editor.
    const cleanContent = this.stripMarkdown(
      libraryTextForEditor(content, librarySources)
    );
    console.log('insertToQuestion called:', { questionKey, contentPreview: cleanContent.slice(0, 100) });
    this.insertingTo = questionKey;
    this.showInsertMenu = null;
    
    // Check if the question already has content - if so, append
    const existingAnswer = this.playgroundContext?.questions.find(q => q.key === questionKey)?.currentAnswer;
    const mode = existingAnswer ? 'append' : 'replace';
    
    this.chatContext.requestInsert(questionKey, cleanContent, mode);
  }

  insertImageToQuestion(questionKey: string, imageUrl: string, imagePrompt?: string): void {
    // Create an HTML img tag for CKEditor insertion
    const altText = imagePrompt ? this.escapeHtml(imagePrompt.slice(0, 100)) : 'AI Generated Image';
    const imageHtml = `<figure class="image"><img src="${this.escapeHtml(imageUrl)}" alt="${altText}" /></figure>`;
    
    console.log('insertImageToQuestion called:', { questionKey, imageUrl, imageHtml });
    this.insertingTo = questionKey;
    this.showInsertMenu = null;
    
    // Check if the question already has content - if so, append
    const existingAnswer = this.playgroundContext?.questions.find(q => q.key === questionKey)?.currentAnswer;
    const mode = existingAnswer ? 'append' : 'replace';
    
    this.chatContext.requestInsert(questionKey, imageHtml, mode);
  }

  /**
   * Escape HTML to prevent XSS
   */
  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
  
  /**
   * Convert markdown to HTML for CKEditor insertion
   * CKEditor uses HTML, so we need to convert markdown to proper HTML tags
   */
  private stripMarkdown(text: string): string {
    if (!text) return '';
    
    let result = text;
    
    // Remove code blocks first (before other processing)
    result = result.replace(/```[\s\S]*?```/g, '');
    
    // Remove inline code but keep content
    result = result.replace(/`([^`]+)`/g, '$1');
    
    // Remove images
    result = result.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
    
    // Convert links to just text (or keep as HTML links)
    result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    
    // Process line by line
    const lines = result.split('\n');
    const htmlLines: string[] = [];
    let inList = false;
    let listType: 'ul' | 'ol' | null = null;
    
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      
      // Check for headers
      const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headerMatch) {
        if (inList) {
          htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>');
          inList = false;
          listType = null;
        }
        const level = headerMatch[1].length;
        const headerText = this.processInlineMarkdown(headerMatch[2]);
        htmlLines.push(`<h${level}>${headerText}</h${level}>`);
        continue;
      }
      
      // Check for unordered list items
      const ulMatch = line.match(/^(\s*)[\*\-\+]\s+(.+)$/);
      if (ulMatch) {
        if (!inList || listType !== 'ul') {
          if (inList) htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>');
          htmlLines.push('<ul>');
          inList = true;
          listType = 'ul';
        }
        const itemText = this.processInlineMarkdown(ulMatch[2]);
        htmlLines.push(`<li>${itemText}</li>`);
        continue;
      }
      
      // Check for ordered list items
      const olMatch = line.match(/^(\s*)\d+\.\s+(.+)$/);
      if (olMatch) {
        if (!inList || listType !== 'ol') {
          if (inList) htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>');
          htmlLines.push('<ol>');
          inList = true;
          listType = 'ol';
        }
        const itemText = this.processInlineMarkdown(olMatch[2]);
        htmlLines.push(`<li>${itemText}</li>`);
        continue;
      }
      
      // Close list if we hit a non-list line
      if (inList && line.trim() !== '') {
        htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>');
        inList = false;
        listType = null;
      }
      
      // Check for blockquotes
      const blockquoteMatch = line.match(/^>\s*(.*)$/);
      if (blockquoteMatch) {
        const quoteText = this.processInlineMarkdown(blockquoteMatch[1]);
        htmlLines.push(`<blockquote>${quoteText}</blockquote>`);
        continue;
      }
      
      // Skip horizontal rules
      if (/^[-*_]{3,}\s*$/.test(line)) {
        htmlLines.push('<hr>');
        continue;
      }
      
      // Empty line = paragraph break
      if (line.trim() === '') {
        if (!inList) {
          htmlLines.push('</p><p>');
        }
        continue;
      }
      
      // Regular text - process inline markdown
      const processedLine = this.processInlineMarkdown(line);
      htmlLines.push(processedLine);
    }
    
    // Close any open list
    if (inList) {
      htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>');
    }
    
    // Join and wrap in paragraph
    let html = htmlLines.join('\n');
    
    // Clean up empty paragraphs
    html = html.replace(/<p>\s*<\/p>/g, '');
    html = html.replace(/^<\/p><p>/, '');
    html = html.replace(/<\/p><p>$/, '');
    
    // Wrap in paragraph if not already wrapped in block element
    if (!html.startsWith('<h') && !html.startsWith('<ul') && !html.startsWith('<ol') && !html.startsWith('<p')) {
      html = '<p>' + html + '</p>';
    }
    
    // Fix double paragraph tags
    html = html.replace(/<\/p>\s*<p>\s*<\/p>\s*<p>/g, '</p><p>');
    
    return html.trim();
  }
  
  /**
   * Process inline markdown (bold, italic) within a line
   */
  private processInlineMarkdown(text: string): string {
    let result = text;
    
    // ***bold italic*** or ___bold italic___
    result = result.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    result = result.replace(/___([^_]+)___/g, '<strong><em>$1</em></strong>');
    
    // **bold** or __bold__
    result = result.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    result = result.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    
    // *italic* or _italic_
    result = result.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    result = result.replace(/(?<![a-zA-Z0-9])_([^_\n]+)_(?![a-zA-Z0-9])/g, '<em>$1</em>');
    
    return result;
  }

  private sanitizeSources(sources?: Source[]): Source[] | undefined {
    if (!sources || sources.length === 0) {
      return this.isDrLogos ? [...this.logosTrustedSources] : undefined;
    }
    if (!this.isDrLogos) return sources;

    const allowedHosts = new Set(
      this.logosTrustedSources.map((s) => {
        try {
          return new URL(s.url).host;
        } catch {
          return '';
        }
      })
    );

    const filtered = sources
      .map((source) => {
        try {
          const url = new URL(source.url);
          if (!allowedHosts.has(url.host)) return null;
          const baseUrl = `${url.protocol}//${url.host}/`;
          const title =
            this.logosTrustedSources.find((s) => s.url === baseUrl)?.title ||
            source.title ||
            baseUrl;
          return { title, url: baseUrl } as Source;
        } catch {
          return null;
        }
      })
      .filter((source): source is Source => !!source);

    return filtered.length > 0 ? filtered : [...this.logosTrustedSources];
  }

  private get isDrLogos(): boolean {
    return this.selectedAi?.id === 'dr-logos';
  }

  getQuestionLabel(key: string): string {
    // Format like "S1-A" to "1A" for compact display
    return key.replace('S', '').replace('-', '');
  }

  EXT_MIME: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt: 'text/plain',
  };

  handleFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    if (file.size > this.MAX_SIZE) {
      this.responses.push({
        type: 'RESPONSE',
        text: `⚠️ That file is ${(file.size / 1024 / 1024).toFixed(1)} MB — limit is 10 MB.`,
      });
      this.scrollToBottom();
      (event.target as HTMLInputElement).value = '';
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const mime = file.type || this.EXT_MIME[ext] || 'application/octet-stream';

    const preview: PendingPreview = { file, mime, uploading: true };
    this.previews.push(preview);
    this.uploading = true;

    const path = `chat-uploads/${Date.now()}_${file.name}`;
    const task = this.storage.upload(path, file, { contentType: mime });

    task
      .snapshotChanges()
      .pipe(
        finalize(async () => {
          preview.uploading = false;
          preview.path = path;
          preview.url = await this.storage
            .ref(path)
            .getDownloadURL()
            .toPromise();
          this.uploading = this.previews.some((p) => p.uploading);
        })
      )
      .subscribe();
  }

  removePreview(i: number) {
    const [preview] = this.previews.splice(i, 1);
    if (preview.path && !preview.uploading) {
      this.storage
        .ref(preview.path)
        .delete()
        .toPromise()
        .catch(() => {});
    }
    this.uploading = this.previews.some((p) => p.uploading);
  }

  toggleChatSize() {
    this.isEnlarged = !this.isEnlarged;
  }

  toggleFullScreen() {
    this.isFullScreen = !this.isFullScreen;
  }

  openImagePreview(
    src: string,
    promptText?: string,
    event?: MouseEvent
  ): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (!src) return;

    if (this.showIntroVideoModal) this.closeIntroVideo();

    // Always remount the overlay so reopening the same image is reliable.
    this.imagePreview = null;
    this.cdRef.detectChanges();
    this.imagePreview = { src, promptText };
    this.cdRef.detectChanges();
  }

  closeImagePreview(event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.imagePreview = null;
    this.cdRef.detectChanges();
  }

  async submitPrompt() {
    if (this.uploading) return;

    const trimmed = this.prompt.trim();
    if (!trimmed && !this.previews.length) return;

    const uid = this.auth.currentUser?.uid;
    if (!uid) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }
    // Auth can finish restoring after this component is constructed on a hard
    // refresh. Rebuild the path from the now-confirmed user before any write.
    this.collectionPath = `users/${uid}/${this.selectedAi.collectionKey}`;
    
    // Create a new session if we don't have one
    if (!this.currentSessionId && uid && trimmed) {
      const title = this.generateSessionTitle(trimmed);
      this.currentSessionId = await this.chatSession.createSession(uid, {
        avatarSlug: this.selectedAi.id,
        avatarName: this.selectedAi.name,
        scopeType: this.activeScope.scopeType,
        scopeId: this.activeScope.scopeId,
        title,
        firstMessagePreview: trimmed,
      });
    }

    // Earlier questions in this conversation: lets the server fall back to
    // recent history for conversations started before it stored the id.
    const priorTurns = this.responses.filter((m) => m.type === 'PROMPT').length;

    if (trimmed) {
      this.responses.push({ text: trimmed, type: 'PROMPT' });
      
      // Persist the prompt to the session
      if (uid && this.currentSessionId) {
        this.chatSession.addMessage(uid, this.currentSessionId, {
          text: trimmed,
          type: 'PROMPT',
        }).catch(err => console.error('Error persisting prompt:', err));
      }
    }

    const attachmentMsgs: DisplayMessage[] = this.previews
      .filter((p) => p.url && !p.uploading)
      .map((p) => ({
        type: 'ATTACHMENT',
        text: p.file.name,
        src: p.url!,
      }));
    this.responses.push(...attachmentMsgs);

    this.cdRef.detectChanges();
    setTimeout(() => this.scrollToBottom(), 0);

    const attachmentList = attachmentMsgs.map((a) => ({
      url: a.src!,
      name: a.text!,
      mime:
        this.EXT_MIME[a.text!.split('.').pop()!.toLowerCase()] ||
        'application/octet-stream',
    }));

    // Build prompt with context and avatar identity
    let fullPrompt = trimmed;
    // Always include avatar identity to ensure AI knows who it is
    const contextPrefix = this.chatContext.buildContextPrompt(
      this.selectedAi.name,
      this.selectedAi.intro
    );
    fullPrompt = contextPrefix + trimmed;

    const docId = this.afs.createId();
    const discussionRef: AngularFirestoreDocument<any> = this.afs.doc(
      `${this.collectionPath}/${docId}`
    );

    // Debug logging
    console.log('Chatbot Debug:', {
      collectionPath: this.collectionPath,
      docId,
      promptLength: fullPrompt.length,
      hasContext: !!this.playgroundContext,
      selectedAi: this.selectedAi.name,
      sessionId: this.currentSessionId,
    });

    // Detect if this is an image generation request for UI feedback
    const isImageGen = this.isImageRequest(trimmed);
    
    await discussionRef.set({
      prompt: fullPrompt,
      attachmentList,
      // Keeps each conversation's history separate (and quick to read).
      ...(this.currentSessionId ? { conversationId: this.currentSessionId } : {}),
      priorTurns,
      clientFeatures: [LIBRARY_CHIPS_FEATURE],
    });
    this.startThinking(isImageGen);
    this.cdRef.detectChanges();

    this.prompt = '';
    this.previews = [];
    this.uploading = false;
    this.status = 'sure, one sec';

    // The reply is shown as the server streams it, instead of only once it
    // is complete; the finished text then replaces it with its citations.
    let liveSlot: DisplayMessage | null = null;
    const unsub = discussionRef.valueChanges().subscribe({
      next: (snap) => {
        if (!snap?.status) return;
        const state = snap.status.state;

        switch (state) {
          case 'PROCESSING':
            if (snap.status.streaming && snap.response && !isImageGen) {
              if (!liveSlot) {
                this.stopThinking();
                this.status = '';
                liveSlot = {
                  type: 'RESPONSE',
                  text: '',
                  streaming: true,
                  insertable: this.hasContext,
                };
                this.responses.push(liveSlot);
              }
              liveSlot.text = snap.response;
              this.cdRef.detectChanges();
              this.scrollToBottom('auto');
              break;
            }
            if (!liveSlot) {
              this.startThinking(isImageGen);
              this.status = isImageGen ? 'generating your image...' : 'preparing your answer...';
            }
            break;

          case 'COMPLETED':
            this.stopThinking();
            this.status = '';
            if (snap.response) {
              const sources = this.sanitizeSources(snap.sources || undefined);
              const librarySources = sanitizeLibrarySources(snap.librarySources);
              const finish = (slot: DisplayMessage) => {
                slot.text = snap.response;
                slot.streaming = false;
                slot.sources = sources;
                slot.librarySources = librarySources;

                // Persist the response to the session (including sources)
                if (uid && this.currentSessionId) {
                  this.chatSession.addMessage(uid, this.currentSessionId, {
                    text: snap.response,
                    type: 'RESPONSE',
                    sources: sources || undefined,
                    librarySources,
                  }).catch(err => console.error('Error persisting response:', err));
                }

                this.cdRef.detectChanges();
                setTimeout(() => this.scrollToBottom('smooth'), 0);
              };

              if (liveSlot) {
                finish(liveSlot);
              } else {
                // Nothing was streamed (another model, or a very short
                // reply): reveal it quickly rather than all at once.
                const slot: DisplayMessage = {
                  type: 'RESPONSE',
                  text: '',
                  streaming: true,
                  insertable: this.hasContext,  // Mark as insertable if in playground context
                };
                this.responses.push(slot);
                this.cdRef.detectChanges();
                setTimeout(() => this.scrollToBottom('auto'), 0);
                this.typewriterEffect(snap.response, slot, () => finish(slot));
              }
            }
            if (snap.imageUrl) {
              // Find the last user prompt to use for the image filename
              const lastPrompt = [...this.responses].reverse().find(r => r.type === 'PROMPT');
              const imagePrompt = lastPrompt?.text || undefined;
              
              this.responses.push({ 
                src: snap.imageUrl, 
                type: 'IMAGE',
                imageDocId: snap.imageDocId || undefined,
                imagePrompt: imagePrompt
              });
              
              // Persist the image to the session
              if (uid && this.currentSessionId) {
                this.chatSession.addMessage(uid, this.currentSessionId, {
                  text: '',
                  type: 'IMAGE',
                  imageUrl: snap.imageUrl,
                  imageDocId: snap.imageDocId || undefined,
                  imagePrompt: imagePrompt,
                }).catch(err => console.error('Error persisting image:', err));
              }
            }
            this.cdRef.detectChanges();
            setTimeout(() => this.scrollToBottom(), 0);
            unsub.unsubscribe();
            break;

          case 'ERRORED':
            this.stopThinking();
            console.error('Chatbot Error:', snap.status);
            // Show the user-friendly error message from the backend
            const errorMessage = snap.response || snap.status?.error || 'Something went wrong. Please try again.';
            if (liveSlot) {
              // Replace the partial reply rather than leaving it half-written.
              liveSlot.text = errorMessage;
              liveSlot.streaming = false;
              liveSlot.insertable = false;
            } else {
              this.responses.push({
                type: 'RESPONSE',
                text: errorMessage,
              });
            }
            
            // Persist error response to the session
            if (uid && this.currentSessionId) {
              this.chatSession.addMessage(uid, this.currentSessionId, {
                text: errorMessage,
                type: 'RESPONSE',
              }).catch(err => console.error('Error persisting error response:', err));
            }
            
            this.status = '';
            this.cdRef.detectChanges();
            setTimeout(() => this.scrollToBottom(), 0);
            unsub.unsubscribe();
            break;
        }
      },
      error: (err) => {
        console.error(err);
        this.errorMsg = err.message;
        unsub.unsubscribe();
      },
    });
  }

  private buildScope(context: PlaygroundContext | null): ChatScope {
    if (context?.solutionId) {
      return {
        scopeType: 'SOLUTION',
        scopeId: context.solutionId,
        scopeKey: buildChatScopeKey('SOLUTION', context.solutionId),
        autoRestore: true,
      };
    }

    const routeSolutionId = this.getSolutionIdFromRoute();
    if (routeSolutionId) {
      return {
        scopeType: 'SOLUTION',
        scopeId: routeSolutionId,
        scopeKey: buildChatScopeKey('SOLUTION', routeSolutionId),
        autoRestore: true,
      };
    }

    return {
      scopeType: 'GLOBAL',
      scopeId: null,
      scopeKey: buildChatScopeKey('GLOBAL', null),
      autoRestore: false,
    };
  }

  private getSolutionIdFromRoute(): string | null {
    const currentUrl = this.router.url || '';
    const path = currentUrl.split('?')[0];
    const match = path.match(/\/playground-steps\/([^/?#]+)/);
    if (match?.[1]) return match[1];

    try {
      const querySolutionId = this.router.parseUrl(currentUrl).queryParams[
        'solution'
      ];
      return typeof querySolutionId === 'string' && querySolutionId
        ? querySolutionId
        : null;
    } catch {
      return null;
    }
  }

  private handleScopeChange(): void {
    this.messagesSub?.unsubscribe();
    this.currentSessionId = null;
    this.responses = [];
    this.sessions = [];
    this.showHistoryPanel = false;
    this.shouldAutoRestoreHistory = this.activeScope.autoRestore;
    this.loadSessionsForCurrentAvatar();
  }

  endChat() {
    // Don't delete documents - they're now persisted in sessions
    // Just close the chat panel
    this.toggleBot();
  }

  scrollToBottom(behavior: ScrollBehavior = 'smooth'): void {
    const chatbox = document.getElementById('chatbox');
    if (chatbox) {
      chatbox.scrollTo({ top: chatbox.scrollHeight, behavior });
    }
  }

  protected typewriterEffect(
    fullText: string,
    msg: DisplayMessage,
    done: () => void
  ): void {
    let i = 0;
    // About 30 steps whatever the length, so a long reply is not held back.
    const chunkSize = Math.max(8, Math.ceil(fullText.length / 30));
    msg.text = msg.text || '';

    const id = setInterval(() => {
      const next = fullText.slice(i, i + chunkSize);
      msg.text += next;
      i += next.length;

      this.cdRef.detectChanges();
      this.scrollToBottom('auto');

      if (i >= fullText.length) {
        clearInterval(id);
        this.scrollToBottom('smooth');
        done();
      }
    }, 10);
  }

  copyChat() {
    let result = `${this.selectedAi.name}: ${this.introMessage.text}`;
    if (this.introMessage.link) {
      result +=
        ' ' +
        this.introMessage.link.text +
        ' (' +
        this.introMessage.link.url +
        ')';
    }

    for (const msg of this.responses) {
      if (msg.type === 'PROMPT') {
        result += `\n\nYou: ${msg.text}`;
      } else {
        result += `\n\n${this.selectedAi.name}: ${msg.text}`;
      }
    }

    navigator.clipboard.writeText(result).then(
      () => {
        this.copyButtonText = 'Copied!';
        setTimeout(() => {
          this.copyButtonText = 'Copy';
        }, 2000);
      },
      (err) => {
        console.error('Failed to copy chat:', err);
      }
    );
  }

  copySingleMessage(text: string, index: number) {
    const formattedMessage = this.formatText(text);

    const blobPlain = new Blob([formattedMessage], { type: 'text/plain' });
    const blobHtml = new Blob([formattedMessage], { type: 'text/html' });

    const clipboardItem = new ClipboardItem({
      'text/plain': blobPlain,
      'text/html': blobHtml,
    });

    navigator.clipboard.write([clipboardItem]).then(
      () => {
        this.singleCopyStates[index] = 'Copied!';
        setTimeout(() => {
          this.singleCopyStates[index] = 'Copy';
        }, 2000);
      },
      (err) => {
        console.error('Failed to copy single message:', err);
      }
    );
  }

  formatText(value: string, librarySources?: LibrarySource[]): string {
    if (!value) return '';

    // Library citation tags become numbered links once the text is HTML.
    const citations = protectLibraryCitations(value, librarySources);
    let formatted = citations.text;
    formatted = formatted.replace(/^# (.*?)$/gm, '<h1>$1</h1>');
    formatted = formatted.replace(/^## (.*?)$/gm, '<h2>$1</h2>');
    formatted = formatted.replace(/^### (.*?)$/gm, '<h3>$1</h3>');

    formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');

    formatted = formatted.replace(/^\* (.*?)(?=\n|$)/gm, '<li>$1</li>');
    formatted = formatted.replace(/(<li>.*?<\/li>)/g, '<ul>$1</ul>');

    formatted = formatted.replace(/\n/g, '<br>');

    formatted = formatted.replace(
      /\[(.*?)\]\((.*?)\)/g,
      '<a class="text-blue-500 underline" target="_blank" href="$2">$1</a>'
    );

    return citations.restore(formatted);
  }

  async deleteAllDocuments(): Promise<void> {
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    this.collectionPath = `users/${uid}/${this.selectedAi.collectionKey}`;
    const batch = this.afs.firestore.batch();
    const snapshot = await this.afs.collection(this.collectionPath).ref.get();
    snapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });
    await batch.commit();
  }

  async downloadImage(src: string, promptText?: string) {
    // Generate a meaningful filename from the prompt
    let filename: string;
    
    if (promptText) {
      // Clean the prompt to create a filename-safe string
      const cleanPrompt = promptText
        .toLowerCase()
        .replace(/^(generate|create|make|draw|paint|design|render|produce)\s+(an?\s+)?(image|picture|photo|illustration|artwork|visual|graphic)\s+(of|for|showing|depicting|illustrating)?\s*/i, '')
        .replace(/[^a-z0-9\s]/gi, '') // Remove special characters
        .trim()
        .split(/\s+/)
        .slice(0, 6) // Take first 6 words
        .join('-');
      
      const timestamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      filename = `${this.getDisplayName(this.selectedAi)}-${cleanPrompt || 'image'}-${timestamp}.png`;
    } else {
      filename = `${this.getDisplayName(this.selectedAi)}-image-${Date.now()}.png`;
    }

    try {
      const response = await fetch(src, { mode: 'cors' });
      if (!response.ok) throw new Error('Network response was not ok');
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      window.open(src, '_blank', 'noopener');
    }
  }

  handleComposerKey(event: KeyboardEvent) {
    if ((event as any).isComposing) return;

    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      if (!this.uploading) {
        this.submitPrompt();
      }
    }
  }

  /**
   * Detects if the prompt is requesting an image generation
   */
  private isImageRequest(prompt: string): boolean {
    return isImageGenerationRequest(prompt);
  }

  /**
   * Inserts an image generation prompt prefix into the input
   */
  insertImagePrompt(): void {
    const prefix = this.translate.instant('chatbot.imageGeneration.promptPrefix');
    // Check if prompt already starts with the prefix (case-insensitive)
    const lowerPrompt = this.prompt.toLowerCase();
    const lowerPrefix = prefix.toLowerCase();
    if (!lowerPrompt.startsWith(lowerPrefix)) {
      this.prompt = prefix + this.prompt;
    }
    // Focus the textarea
    setTimeout(() => {
      const textarea = document.querySelector('textarea[placeholder*="Ask"]') as HTMLTextAreaElement;
      if (textarea) {
        textarea.focus();
        // Move cursor to end
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 0);
  }

  private startThinking(forImageGeneration = false): void {
    if (this.thinkingTimer) {
      clearInterval(this.thinkingTimer);
      this.thinkingTimer = undefined;
    }

    this.uiPhase = 'thinking';
    this.isGeneratingImage = forImageGeneration;
    this.thinkingIndex = 0;
    
    const phrases = forImageGeneration ? this.imageThinkingPhrases : this.thinkingPhrases;
    this.thinkingLabel = phrases[this.thinkingIndex];

    this.thinkingTimer = setInterval(() => {
      this.thinkingIndex = (this.thinkingIndex + 1) % phrases.length;
      this.thinkingLabel = phrases[this.thinkingIndex];
    }, 900);
  }

  private stopThinking(): void {
    if (this.thinkingTimer) {
      clearInterval(this.thinkingTimer);
      this.thinkingTimer = undefined;
    }
    this.uiPhase = 'idle';
    this.isGeneratingImage = false;
  }
}
