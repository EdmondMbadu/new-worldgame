import { AfterViewInit, Component, ElementRef, HostListener, Input, NgZone, OnDestroy, OnInit, ViewChild, ViewChildren, QueryList } from '@angular/core';
import { Router, NavigationEnd, Route } from '@angular/router';
import { formatStudioReport } from './studio-report';
import { INFOGRAPHIC_DIRECTION_LIMIT, infographicDirection } from '../../../../functions/src/shared/infographic';
import { prepareStudioContent, studioLogo, type StudioContent } from './studio-content';
import { PolicyBrief, PolicyBriefContext, PolicyBriefScope, POLICY_BRIEF_REPORT, parsePolicyBrief, policyBriefToText } from '../../../../functions/src/shared/policy-brief';
import { buildPolicyBriefSource } from 'src/app/utils/policy-brief-source';
import { AuthService } from 'src/app/services/auth.service';
import { ActivatedRoute } from '@angular/router';
import { Comment, Evaluator, Roles, Solution } from 'src/app/models/solution';
import { SolutionService } from 'src/app/services/solution.service';
import { DataService } from 'src/app/services/data.service';
import { User } from 'src/app/models/user';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import {
  AngularFirestore,
  AngularFirestoreDocument,
} from '@angular/fire/compat/firestore';
import { WorkspacePresenceService, WorkspaceVisitor, WritingLocation } from './workspace-presence.service';
import { filter, firstValueFrom, Subject, Subscription, take, timeout, TimeoutError } from 'rxjs';
import {
  getDefaultQuestions,
  PLAYGROUND_QUESTION_KEYS,
  questionRecordToGroups,
} from 'src/app/config/playground-question-schema';
import { ResolvedPlaygroundQuestionTemplate } from 'src/app/models/challenge-question-template';
import { PlaygroundQuestionTemplateService } from 'src/app/services/playground-question-template.service';
import { LanguageService } from 'src/app/services/language.service';
import { ChatContextService, PlaygroundQuestion, PlaygroundContext } from 'src/app/services/chat-context.service';
import {
  DiscussionMessageNotification,
  DiscussionNotificationsService,
} from 'src/app/services/discussion-notifications.service';
import {
  PresenceService,
  TypingPresence,
} from 'src/app/services/presence.service';
import { solutionOwnerIdentity } from 'src/app/utils/solution-ownership';
import { PlaygroundStepComponent } from '../playground-step/playground-step.component';
import type { AlignmentType, Document, ExternalHyperlink, Footer, Paragraph, Table, TextRun } from 'docx';

type DocxModule = typeof import('docx');

type StudioPanel = 'export' | 'feedback' | 'report' | 'presentation' | 'infographic';
type SupportedLanguage = 'en' | 'fr';

interface PlaygroundLanguageContent {
  steps: string[];
  subtitles: string[];
  questions: string[][];
}

interface AiScoreCard {
  label: string;
  scoreValue?: string;
  scoreMax?: string;
  reason?: string;
  raw?: string;
}

interface AiFeedbackDisplay {
  scores: AiScoreCard[];
  improvements: string[];
  readinessLevel?: string;
  readinessDetails?: string;
}

interface AiEvaluatorOption {
  name: string;
  avatarPath: string;
  collectionKey: string;
}

interface ReportType {
  id: string;
  title: string;
  instruction: string;
  summary?: string;
  group: string;
  badge?: string;
  systemPrompt?: string; // Optional custom system prompt for specialized reports
}

type DraftDocxBlock = Paragraph | Table;

interface SavedAiFeedback {
  evaluatorName: string;
  evaluatorKey: string;
  evaluatorAvatar: string;
  feedbackText: string;
  feedbackParsed: AiFeedbackDisplay;
  timestamp: number;
}

type StepProgressState = 'completed' | 'in-progress' | 'not-started';

interface StepProgressSummary {
  answered: number;
  total: number;
  percentage: number;
  state: StepProgressState;
}

@Component({
    selector: 'app-playground-steps',
    templateUrl: './playground-steps.component.html',
    styleUrls: [
      './playground-steps.component.css', './solution-journey.css', './workspace-team.css',
      './studio.css', './studio-tools.css', './studio-reports.css', './studio-infographic.css',
    ],
    standalone: false
})
export class PlaygroundStepsComponent implements OnInit, AfterViewInit, OnDestroy {
  id: any = '';
  currentSolution: Solution = {};
  teamMembers: User[] = [];
  roles: Roles = {
    facilitator: '',
    teamLeader: '',
    factChecker: '',
  };
  currentUser: User = {};
  showPopUpTeam: boolean[] = [];
  showTeamLeader: boolean = false;
  showFactChecker: boolean = false;
  showFacilitator: boolean = false;
  showPopUpContributors: boolean[] = [];
  showPopUpEvaluators: boolean[] = [];
  showTeamPresencePanel = false;
  teamProfilesLoading = false;
  onlineTeamUids = new Set<string>();
  visibleTeamMembers: User[] = [];
  onlineTeamCount = 0;
  typingTeamMembers: TypingPresence[] = [];
  latestDiscussionMessage: Comment | null = null;
  discussionUnreadNotifications: DiscussionMessageNotification[] = [];
  discussionToastMessage: Comment | null = null;
  showDiscussionToast = false;
  showAddTeamMember: boolean = false;
  showRemoveTeamMember: boolean = false;
  hoverAddTeamMember: boolean = false;
  evaluators: User[] = [];
  etAl: string = '';
  newTeamMember: string = '';
  teamMemberToDelete: string = '';
  evaluatorInviteInput: string = '';
  evaluatorInviteSuggestions: User[] = [];
  selectedEvaluatorUser: User | null = null;
  showEvaluatorSuggestions: boolean = false;
  isSearchingEvaluators: boolean = false;
  isInvitingEvaluator: boolean = false;
  evaluatorInviteStatus: string = '';
  evaluatorInviteError: string = '';
  showHumanInvite: boolean = false;
  sendEvaluatorEmailNow: boolean = true;
  recentEvaluatorInvites: Array<{
    email: string;
    name: string;
    status: 'success' | 'error' | 'exists';
    message?: string;
  }> = [];
  evaluatorInviteSendingState: Record<string, boolean> = {};
  private evaluatorSearchSub?: Subscription;
  private teamPresenceSub?: Subscription;
  private teamTypingSub?: Subscription;
  private discussionUnreadSub?: Subscription;
  private discussionToastTimeout?: ReturnType<typeof setTimeout>;
  private teamPresenceDragCleanup?: () => void;
  private readonly teamPresencePositionStorageKey =
    'playground-team-presence-position-v2';
  private latestDiscussionMessageKey = '';
  private discussionPreviewInitialized = false;

  hoverChangeReadMe: boolean = false;
  updateReadMeBox: boolean = false;
  newReadMe: string = '';

  teamLeader: User = {};
  factChecker: User = {};
  facilitator: User = {};

  currentUserIsTeamleader: boolean = false;
  currentUserIsFactChecker: boolean = false;
  currentUserIsFacilitator: boolean = false;
  isHovering?: boolean;

  private readonly defaultLanguage: SupportedLanguage = 'en';
  private readonly localizedContent: Record<
    SupportedLanguage,
    PlaygroundLanguageContent
  > = {
    en: {
      steps: [
        'Step 1:  Defining the Problem State',
        'Step 2: Envisioning the Preferred State',
        'Step 3: Developing Our Solution',
        'Step 4: Implementation',
        'Step 5: Strategy Outreach',
      ],
      subtitles: [
        'Where we are now',
        'Where we want to be',
        'How we get to the Preferred State',
        'Actions: What, where, who, when, costs, funders, You',
        'Review your draft and prepare it for sharing',
      ],
      questions: [
        [
          `What is the problem you have chosen and why is it important? 
(Answer these questions first from your personal knowledge. Then Ask Bucky.)`,
          `What are the symptoms of this problem? How do you measure it? (Answer these 2 questions first from your personal knowledge. Then Ask Bucky or answer from your knowledge: What are the causes of these symptoms? What underlying systems produce this outcome? What economic, social, technological, environmental, or cultural drivers are involved? Who are the major actors, organizations, agencies, or people involved with the problem? These additional questions can provide deeper insight into the problem.)`,
          `How many people does this problem impact in the world? Where is it most severe? (If you don't know, ask Bucky, or use the data sources provided when you click on the "?" .)`,
          `What will happen if nothing is done to deal with this problem? (Answer this first from your personal knowledge. Then Ask Bucky: "Who will bear the cost if nothing is done?")`,
        ],
        [
          `What is the preferred or ideal state that you want to reach with your solution? What is your goal? What will the world look like if this problem is solved? What will your ideal state look like in terms of equity and sustainability? (Answer these questions first from your personal knowledge. Then Ask Bucky.)`,
          `How will you measure success? How will you know when you reach the preferred state? (Answer this first from your personal knowledge. Then Ask Bucky.)`,
        ],
        [
          "What are some possible solutions? Think of 3 or more. Can they be combined? What is our solution to the problem? What does it do to reach the preferred state? How will it do it? What are the leverage points, where could small changes produce large effects? (If you don't have a solution, ask your teammates for their ideas. If you don't have teammates, check the Solutions Library to get some ideas, and/or Ask Bucky what he thinks is a solution that will get you from the Problem to the Preferred State.)",
          'What technology, programs, policies will it need?',
          'What resources does our solution need? Will it need community buy-in? If so, how will you get it?',
          'Is there a business opportunity in the solution? Is it possible to meet need/solve the problem through a business? If so, what is this business? What will it do or sell? (If this question is not relevant to your solution, ignore it.)',
          'How is our solution part of a circular, regenerative, more equitable economy?',
        ],
        [
          `Cost 1. How much will our strategy cost to test, for a proof-of-concept, in the country where we will test and first implement the solution?  (Answer this as best you can. Then ask Bucky. See `,
          'Cost 2. How much will our strategy cost to implement at scale?',
          'Where will we get the resources and funding or investment needed to implement our solution, to do the above?',
          'Who will implement our solution? Where will it be tested (and first implemented)? Who will be our in-country/on-the-ground partner?',
          'What actions are needed in the next 6-12 months to get our solution implemented? Who will do what, when, where?',
          'What does our implemented strategy look like, in more detail? (For this task ask one of our AI colleagues to describe what the strategy will look like when implemented).',
          'Results 1. Ask Bucky, and/or one of your AI Colleagues, "What are the results of implementing our strategy? What would be the results of providing everyone in a community ____________ (insert description of your strategy) on the local economy, jobs, environment, human health, and other social factors?"',
          'Results 2. Ask Bucky, and/or one of your AI Colleagues, "What would be the results of providing everyone in the world ____________ (insert description of your strategy) on the global economy, additional jobs, environment, human health, and other social factors?"',
          'Describe how your strategy achieves the Preferred State you developed.',
          'Describe how your strategy positively impacts the environment.',
          'Describe the best funding sources for your strategy’s implementation.',
          'Describe how your strategy is equitable and/or socially just.',
          'What would we do with $10,000 to advance the strategy towards implementation?',
          'What can you/your team do — starting now, with just the resources to which you have access, to move your strategy forward?',
        ],
        [
          'Prepare your strategy for publication. (Check the title, team credits and any missing details before you preview.)',
        ],
      ],
    },
    fr: {
      steps: [
        `Étape 1 : Définir l'état du problème`,
        `Étape 2 : Imaginer l'état souhaité`,
        `Étape 3 : Concevoir notre solution`,
        `Étape 4 : Mise en œuvre`,
        `Étape 5 : Diffusion de la stratégie`,
      ],
      subtitles: [
        `Où nous en sommes aujourd'hui`,
        `Où nous voulons être`,
        `Comment atteindre l'état souhaité`,
        `Actions : quoi, où, qui, quand, coûts, financeurs, vous`,
        `Relecture finale et hiérarchisation`,
      ],
      questions: [
        [
          `Quel problème avez-vous choisi et pourquoi est-il important ?
(Répondez d'abord à ces questions selon vos propres connaissances. Puis demandez à Bucky.)`,
          `Quels sont les symptômes de ce problème ? Comment le mesurez-vous ? (Répondez d'abord à ces deux questions selon vos connaissances, puis demandez à Bucky — après ces questions, demandez à Bucky ou répondez selon vos connaissances : quelles sont les causes de ces symptômes ? Cela apporte un éclairage plus profond sur le problème.)`,
          `Combien de personnes ce problème touche-t-il dans le monde ? Où est-il le plus grave ? (Si vous ne le savez pas, demandez à Bucky ou utilisez les sources de données proposées lorsque vous cliquez sur le " ? ".)`,
          `Que se passera-t-il si rien n'est fait pour résoudre ce problème ? (Répondez d'abord selon vos propres connaissances. Puis demandez à Bucky.)`,
        ],
        [
          `Quel est l'état souhaité ou idéal que vous voulez atteindre avec votre solution ? Quel est votre objectif ? À quoi ressemblera le monde si ce problème est résolu ? (Répondez d'abord selon vos propres connaissances. Puis demandez à Bucky.)`,
          `Comment mesurerez-vous le succès ? Comment saurez-vous que vous avez atteint l'état souhaité ? (Répondez d'abord selon vos connaissances. Puis demandez à Bucky.)`,
        ],
        [
          `Que fait notre solution pour atteindre l'état souhaité ? Comment y parvient-elle ? (Si vous n'avez pas encore de solution, consultez la bibliothèque des solutions pour trouver des idées et/ou demandez à Bucky ce qu'il pense être une solution qui vous fera passer de l'état du problème à l'état souhaité.)`,
          `De quelles technologies, programmes ou politiques aura-t-elle besoin ?`,
          `De quelles ressources notre solution a-t-elle besoin ?`,
          `Existe-t-il une opportunité commerciale dans la solution ? Est-il possible de répondre au besoin/de résoudre le problème par une entreprise ? Si oui, quelle est cette entreprise ? Que fera-t-elle ou que vendra-t-elle ? (Si cette question n'est pas pertinente pour votre solution, ignorez-la.)`,
          `En quoi notre solution participe-t-elle à une économie circulaire, régénératrice et plus équitable ?`,
        ],
        [
          `Coût 1. Combien coûtera notre stratégie pour être testée, en preuve de concept, dans le pays où nous la testerons et la mettrons en œuvre pour la première fois ? (Répondez du mieux possible, puis demandez à Bucky. Voir `,
          `Coût 2. Combien coûtera notre stratégie pour être mise en œuvre à grande échelle ?`,
          `Où obtiendrons-nous les ressources et le financement ou l'investissement nécessaires pour mettre en œuvre notre solution, comme décrit ci-dessus ?`,
          `Qui mettra en œuvre notre solution ? Où sera-t-elle testée (et déployée en premier) ? Qui sera notre partenaire sur le terrain/dans le pays ?`,
          `Quelles actions sont nécessaires dans les 6 à 12 prochains mois pour mettre en œuvre notre solution ? Qui fera quoi, quand et où ?`,
          `À quoi ressemble, plus en détail, notre stratégie une fois mise en œuvre ? (Pour cette tâche, demandez à l'un de nos collègues IA de décrire à quoi ressemblera la stratégie une fois en place.)`,
          `Résultats 1. Demandez à Bucky ou à l'un de vos collègues IA : " Quels sont les résultats de la mise en œuvre de notre stratégie ? Quels seraient les effets de fournir à toute une communauté ____________ (décrivez votre stratégie) sur l'économie locale, l'emploi, l'environnement, la santé humaine et d'autres facteurs sociaux ? "`,
          `Résultats 2. Demandez à Bucky ou à l'un de vos collègues IA : " Quels seraient les effets de fournir à toute la planète ____________ (décrivez votre stratégie) sur l'économie mondiale, les emplois supplémentaires, l'environnement, la santé humaine et d'autres facteurs sociaux ? "`,
          `Décrivez comment votre stratégie atteint l'état souhaité que vous avez défini.`,
          `Décrivez comment votre stratégie a un impact positif sur l'environnement.`,
          `Décrivez les meilleures sources de financement pour la mise en œuvre de votre stratégie.`,
          `Décrivez en quoi votre stratégie est équitable et/ou socialement juste.`,
          `Que ferions-nous avec 10 000 $ pour faire avancer la stratégie vers la mise en œuvre ?`,
          `Que pouvez-vous/votre équipe faire — dès maintenant, avec les seules ressources auxquelles vous avez accès — pour faire progresser votre stratégie ?`,
        ],
        [
          `Préparez votre stratégie pour la publication. (Vérifiez le titre, les noms des membres de l’équipe et les détails manquants avant l’aperçu.)`,
        ],
      ],
    },

  };

  private readonly buttonLabels: Record<
    SupportedLanguage,
    { next: string; preview: string }
  > = {
    en: { next: 'Next', preview: 'Preview Solution' },
    fr: { next: 'Suivant', preview: 'Prévisualiser la solution' },
  };

  currentLanguage: SupportedLanguage = this.defaultLanguage;
  steps: string[] = [...this.localizedContent[this.defaultLanguage].steps];
  subtitles: string[] = [
    ...this.localizedContent[this.defaultLanguage].subtitles,
  ];
  preferredStateGraphicUrl = '/blogs/custom-storyboard';
  display: boolean[] = [];
  buttontexts: string[] = [];
  AllQuestions: Array<Array<string>> = this.localizedContent[
    this.defaultLanguage
  ].questions.map((group) => [...group]);
  activeQuestionTemplate: ResolvedPlaygroundQuestionTemplate | null = null;
  private langSub?: Subscription;
  private insertRequestSub?: Subscription;
  private solutionSub?: Subscription;
  private questionTemplateSub?: Subscription;
  private teamRosterSignature = '';
  private teamRosterRequestId = 0;
  aiFeedbackLoading = false;
  aiFeedbackStatus = '';
  aiFeedbackError = '';
  aiFeedbackText = '';
  aiFeedbackFormatted = '';
  aiFeedbackParsed: AiFeedbackDisplay = { scores: [], improvements: [] };
  currentDraftText = '';
  stepProgress: StepProgressSummary[] = [];
  private aiFeedbackDocSub?: Subscription;
  reportLoading = false;
  reportStatus = '';
  reportError = '';
  reportText = '';
  reportFormatted = '';
  editingReport = true;
  reportSections: string[] = [];
  reportHeading = '';
  reportByline = '';
  reportDate = '';
  reportFocus = '';
  private reportOptions = new Map<string, { focus: string; instruction: string }>();
  reportInstruction = '';
  selectedReportTypeId = 'executive-summary';
  policyBriefContext: PolicyBriefContext = { audience: '', jurisdiction: '', decision: '' };
  policyBriefScope: PolicyBriefScope['mode'] = 'whole-strategy';
  policyBriefFocus = '';
  policyBrief: PolicyBrief | null = null;
  private reportResultTypeId = '';
  private reportDocSub?: Subscription;
  private docx?: DocxModule;

  private async loadDocx(): Promise<DocxModule> {
    return this.docx ??= await import('docx');
  }

  // Download loading states
  @ViewChild('downloadDialog') private downloadDialog?: ElementRef<HTMLDialogElement>;
  readonly exportScopes = ['complete', 'draft'] as const;
  readonly exportFormats = ['pdf', 'docx'] as const;
  downloadId = '';
  downloadStatus = '';
  downloadError = false;
  downloadingReportPdf = false;
  downloadingReportDocx = false;
  downloadingFeedbackPdf = false;
  reportDownloadStatus = '';
  feedbackDownloadStatus = '';
  presentationTitle = '';
  presentationCount = 0;
  presentationPresentUrl = '';
  infographicZoom = false;
  infographicUnavailable = false;

  // AI Evaluator selection
  aiEvaluatorOptions: AiEvaluatorOption[] = [
    { name: 'Buckminster Fuller', avatarPath: '../../../assets/img/fuller.jpg', collectionKey: 'bucky' },
    { name: 'Marie Curie', avatarPath: '../../../assets/img/marie-curie.jpg', collectionKey: 'marie' },
    { name: 'Albert Einstein', avatarPath: '../../../assets/img/albert.png', collectionKey: 'albert' },
    { name: 'Rachel Carson', avatarPath: '../../../assets/img/rachel-carlson.jpeg', collectionKey: 'rachel' },
    { name: 'Nelson Mandela', avatarPath: '../../../assets/img/mandela.png', collectionKey: 'mandela' },
    { name: 'Mahatma Gandhi', avatarPath: '../../../assets/img/gandhi.jpg', collectionKey: 'gandhi' },
    { name: 'Zara Nkosi', avatarPath: '../../../assets/img/zara-agent.png', collectionKey: 'zara' },
    { name: 'Arjun Patel', avatarPath: '../../../assets/img/arjun-agent.png', collectionKey: 'arjun' },
    { name: 'Sofia Morales', avatarPath: '../../../assets/img/sofia-agent.png', collectionKey: 'sofia' },
    { name: 'Li Wei', avatarPath: '../../../assets/img/li-agent.png', collectionKey: 'li' },
    { name: 'Amina Al-Sayed', avatarPath: '../../../assets/img/amina-agent.png', collectionKey: 'amina' },
    { name: 'Elena Volkov', avatarPath: '../../../assets/img/elena-agent.png', collectionKey: 'elena' },
    { name: 'Tane Kahu', avatarPath: '../../../assets/img/tane-agent.png', collectionKey: 'tane' },
  ];
  selectedAiEvaluator: AiEvaluatorOption = this.aiEvaluatorOptions[0];
  feedbackEvaluator = this.selectedAiEvaluator;
  posterIndex: number | null = null;
  @ViewChild('stepViewport') private stepViewport?: ElementRef<HTMLElement>;
  @ViewChild('studio') private studio?: ElementRef<HTMLElement>;
  @ViewChild('studioOptions') private studioOptions?: ElementRef<HTMLDialogElement>;
  @ViewChild('toolBody') private toolBody?: ElementRef<HTMLElement>;
  savingFor: StudioPanel | null = null;
  studioSaveError = '';

  studioActivePanel: StudioPanel | null = null;
  readonly studioTools = [
    {
      id: 'export',
      en: { title: 'Export', hint: 'PDF or Word' },
      fr: { title: 'Exporter', hint: 'PDF ou Word' },
      icon: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    },
    {
      id: 'feedback',
      en: { title: 'Feedback', hint: 'AI or peers' },
      fr: { title: 'Avis', hint: 'IA ou pairs' },
      icon: 'M21 11a9 8 0 0 1-9 8 10 10 0 0 1-4-.8L3 21l1.4-5.7A8 8 0 0 1 3 11a9 8 0 1 1 18 0ZM8 10h8m-8 4h5',
    },
    {
      id: 'report',
      en: { title: 'Report', hint: '14 formats' },
      fr: { title: 'Rapport', hint: '14 formats' },
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8m-8 4h5',
    },
    {
      id: 'presentation',
      en: { title: 'Slide deck', hint: 'PPTX & PDF' },
      fr: { title: 'Diaporama', hint: 'PPTX et PDF' },
      icon: 'M2 4h20M4 4v12h16V4M12 16v5m-4 0h8M8 12l3-3 2 2 3-3',
    },
    {
      id: 'infographic',
      en: { title: 'Infographic', hint: 'Visual summary' },
      fr: { title: 'Infographie', hint: 'Résumé visuel' },
      icon: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2ZM7.5 16v-4m4.5 4V8m4.5 8v-6',
    },
  ] as const;

  hasStudioResult(tool: StudioPanel): boolean {
    switch (tool) {
      case 'feedback': return !!this.aiFeedbackText;
      case 'report': return !!this.reportText;
      case 'presentation': return !!(this.presentationReady || this.presentationGoogleSlidesUrl || this.presentationPptxUrl);
      case 'infographic': return !!this.infographicImageUrl;
      case 'export': return false;
    }
  }

  focusStudio() {
    const studio = this.studio?.nativeElement;
    studio?.focus({ preventScroll: true });
    studio?.scrollIntoView({ block: 'start' });
  }

  toggleStudio(tool: StudioPanel) {
    if (tool === 'export') {
      if (!this.downloadId) {
        this.downloadStatus = '';
        this.downloadError = false;
      }
      this.downloadDialog?.nativeElement.showModal();
      return;
    }
    if (tool === 'presentation' && !this.presentationLoading) this.restoreSavedDeck();
    this.studioActivePanel = tool;
    this.infographicZoom = false;
    this.editingInfographic = false;
    this.studioSaveError = '';
    const dialog = this.studioOptions?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
  }

  // Returning false from an Angular click binding cancels descendant links.
  closeOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target === dialog) dialog.close();
  }

  closeStudioTool() {
    this.studioOptions?.nativeElement.close();
    this.hideEvaluatorSuggestions();
    this.studioActivePanel = null;
  }

  isStudioBusy(tool: StudioPanel): boolean {
    if (this.savingFor === tool) return true;
    switch (tool) {
      case 'report': return this.reportLoading;
      case 'feedback': return this.aiFeedbackLoading;
      case 'infographic': return this.infographicLoading;
      case 'presentation': return this.presentationLoading;
      default: return !!this.downloadId;
    }
  }

  get studioError(): string {
    if (this.studioSaveError) return this.studioSaveError;
    switch (this.studioActivePanel) {
      case 'report': return this.reportError;
      case 'feedback': return this.showHumanInvite ? '' : this.aiFeedbackError;
      case 'infographic': return this.infographicError;
      case 'presentation': return this.presentationError;
      default: return '';
    }
  }

  get studioProgress(): string {
    if (this.savingFor === this.studioActivePanel) return this.fr ? 'Enregistrement…' : 'Saving your changes…';
    switch (this.studioActivePanel) {
      case 'report': return this.reportStatus;
      case 'feedback': return this.aiFeedbackStatus;
      case 'infographic': return this.infographicStatus;
      case 'presentation': return this.presentationStatus;
      default: return '';
    }
  }

  // Use the editor's normal save and conflict checks before asking for a new result.
  async createStudioResult() {
    const tool = this.studioActivePanel;
    if (!tool || this.isStudioBusy(tool) || this.savingFor) return;
    this.studioSaveError = '';
    this.savingFor = tool;
    try {
      const writer = this.playgroundStepComponents?.first;
      if (writer?.isStrategyReviewStep) {
        if (writer.strategyBusy || !(await writer.canLeave())) throw new Error('Unsaved changes');
        this.currentDraftText = this.toPlainTextWithBreaks(this.exportDraftHtml) || this.extractStatusResponses();
      }
    } catch {
      this.studioSaveError = this.fr ? 'Enregistrez les modifications de l’étape 5 avant de réessayer.'
        : 'Finish saving your Step 5 changes, then try again.';
      return;
    } finally {
      this.savingFor = null;
    }
    if (tool !== this.studioActivePanel) return;
    if (tool === 'report') return this.generateReport();
    if (tool === 'feedback') return this.requestAiFeedback();
    if (tool === 'presentation') return this.generateAiPresentation();
    if (tool === 'infographic') return this.generateInfographic();
  }

  // Presentation generation state
  presentationLoading = false;
  presentationStatus = '';
  presentationError = '';
  presentationGoogleSlidesUrl = '';
  presentationGoogleId = '';
  presentationPptxUrl = '';
  presentationReady = false;
  private presentationRequestSub?: Subscription;
  private deckMetadataSub?: Subscription;

  // Reuse the last Studio export on refresh. The original file is available
  // immediately, even if the additional slide count and Google links are offline.
  private restoreSavedDeck() {
    const solutionId = this.currentSolution.solutionId || this.id;
    if (!solutionId) return;
    let latest: { url: string; id: string; title: string; date: number } | undefined;
    for (const doc of this.currentSolution.documents || []) {
      if (!doc.downloadURL || (latest && latest.date >= (doc.dateSorted || 0))) continue;
      try {
        const url = new URL(doc.downloadURL);
        if (url.origin !== 'https://firebasestorage.googleapis.com') continue;
        const path = decodeURIComponent(url.pathname);
        const match = path.match(/^\/v0\/b\/[^/]+\/o\/ai-presentations\/[^/]+\/([^/]+)\/([\w-]+)\.pptx$/);
        if (!match || match[1] !== solutionId) continue;
        latest = { url: doc.downloadURL, id: match[2], title: doc.name || '', date: doc.dateSorted || 0 };
      } catch { /* Ignore malformed or unrelated attachments. */ }
    }
    if (!latest || latest.url === this.presentationPptxUrl) return;
    const { url, id, title } = latest;
    this.presentationReady = true;
    this.presentationPptxUrl = url;
    this.presentationTitle = title || this.currentSolution.title || '';
    this.presentationCount = 0;
    this.presentationGoogleId = this.presentationGoogleSlidesUrl = this.presentationPresentUrl = '';
    this.deckMetadataSub?.unsubscribe();
    this.deckMetadataSub = this.data.getPresentationById(solutionId, id).pipe(take(1)).subscribe({
      next: deck => {
        if (!deck || this.presentationPptxUrl !== url || deck.pptxDownloadURL !== url) return;
        this.presentationCount = deck.slideCount || deck.slides?.length || 0;
        this.presentationGoogleId = deck.googleSlidesId || '';
        this.presentationGoogleSlidesUrl = deck.googleSlidesEditUrl || deck.googleSlidesUrl || '';
        this.presentationPresentUrl = deck.googleSlidesPresentUrl || '';
      },
      error: () => { /* The document remains downloadable. */ },
    });
  }

  // Infographic generation state
  editingInfographic = false;
  visualDirection = '';
  readonly directionLimit = INFOGRAPHIC_DIRECTION_LIMIT;
  readonly directionIdeas = {
    en: [
      { label: 'Before & after', text: 'Compare life before and after the solution, side by side.' },
      { label: 'Who benefits', text: 'Focus on the people who benefit and show how their daily lives change.' },
      { label: 'How it works', text: 'Show how the solution works in a simple sequence from left to right.' },
    ],
    fr: [
      { label: 'Avant et après', text: 'Comparez côte à côte la vie avant et après la mise en œuvre de la solution.' },
      { label: 'Bénéficiaires', text: 'Montrez qui bénéficie de la solution et comment elle change leur quotidien.' },
      { label: 'Fonctionnement', text: 'Illustrez le fonctionnement de la solution par étapes, de gauche à droite.' },
    ],
  };
  infographicLoading = false;
  infographicStatus = '';
  infographicError = '';
  infographicImageUrl = '';
  infographicFile?: { href: string; filename: string; format: string };
  private infographicFetch?: AbortController;
  private infographicDocSub?: Subscription;
  @ViewChild('teamPresenceMenuRef') teamPresenceMenuRef?: ElementRef;
  @ViewChild('teamPresenceDragHandleRef', { static: true })
  teamPresenceDragHandleRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('teamPresenceTriggerRef', { static: true })
  teamPresenceTriggerRef?: ElementRef<HTMLButtonElement>;
  @ViewChildren(PlaygroundStepComponent) playgroundStepComponents!: QueryList<PlaygroundStepComponent>;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.showTeamPresencePanel && this.teamPresenceMenuRef) {
      // A presence update may replace an avatar before this click bubbles.
      const clickedInside = event.composedPath().includes(this.teamPresenceMenuRef.nativeElement);
      if (!clickedInside) {
        this.showTeamPresencePanel = false;
      }
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showTeamPresencePanel) this.closeTeam();
  }

  constructor(
    public auth: AuthService,
    private activatedRoute: ActivatedRoute,
    private solution: SolutionService,
    public data: DataService,
    private router: Router,
    private fns: AngularFireFunctions,
    private languageService: LanguageService,
    private afs: AngularFirestore,
    private chatContext: ChatContextService,
    private presence: PresenceService,
    private workspacePresence: WorkspacePresenceService,
    private discussionNotifications: DiscussionNotificationsService,
    private ngZone: NgZone,
    private questionTemplates: PlaygroundQuestionTemplateService
  ) {
    this.currentUser = this.auth.currentUser;
    this.id = this.activatedRoute.snapshot.paramMap.get('id');
    const requestedStep = this.activatedRoute.snapshot.queryParamMap.get('step');
    const parsedStep = requestedStep === null ? NaN : Number(requestedStep);
    if (
      Number.isInteger(parsedStep) &&
      parsedStep >= 0 &&
      parsedStep < this.steps.length
    ) {
      this.currentIndexDisplay = parsedStep;
    }
    
    // Real-time subscription to solution data
    this.solutionSub = this.solution.getSolution(this.id).subscribe((data: any) => {
      if (!data) return;
      
      const isFirstLoad = !this.currentSolution?.solutionId;
      
      // Update solution data
      this.currentSolution = data;
      const previousRoles = this.roles;
      this.roles = this.currentSolution.roles || {};
      this.refreshStepProgress();
      this.updateDiscussionPreview(this.currentSolution.discussion);
      this.updateCurrentDraftText();

      const nextTeamRosterSignature = JSON.stringify(this.getSolutionTeamEmails().sort());
      const teamRosterChanged =
        nextTeamRosterSignature !== this.teamRosterSignature;
      this.teamRosterSignature = nextTeamRosterSignature;

      if (teamRosterChanged) {
        void this.getMembers();
      } else if (this.roles.teamLeader !== previousRoles.teamLeader ||
                 this.roles.facilitator !== previousRoles.facilitator ||
                 this.roles.factChecker !== previousRoles.factChecker) {
        this.updateTeamRoles();
      }
      
      if (isFirstLoad) {
        this.watchQuestionTemplate();
        // First load - initialize everything
        this.currentSolution.evaluators?.forEach((ev: any) => {
          this.evaluators.push(ev);
        });
        this.etAl =
          Object.keys(this.currentSolution.participants!).length > 1
            ? 'Et al'
            : '';
        this.newReadMe = this.currentSolution.description!;

        this.getEvaluators();
        this.loadSavedFeedback();
        // Set up chat context after solution loads
        this.setupChatContext();
      } else {
        // Subsequent updates - update chat context with latest data
        this.updateChatContextStep();
      }
    });
    this.initializeLanguageSupport();
  }

  ngAfterViewInit(): void {
    this.scrollToStep();
    this.initializeTeamPresenceDragging();
  }

  private initializeTeamPresenceDragging(): void {
    if (typeof window === 'undefined') return;

    const menu = this.teamPresenceMenuRef?.nativeElement as HTMLElement | undefined;
    const handle = this.teamPresenceDragHandleRef?.nativeElement;
    const trigger = this.teamPresenceTriggerRef?.nativeElement;
    if (!menu || !handle || !trigger) return;

    let activePointerId: number | null = null;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let menuStartLeft = 0;
    let menuStartTop = 0;

    const setMenuPosition = (
      requestedLeft: number,
      requestedTop: number,
      persist: boolean
    ) => {
      // Leave enough room for the grip, which intentionally sits just outside
      // the panel edge, so the draggable control always remains reachable.
      const margin = 20;
      const minimumTop = 84;
      const menuWidth = Math.max(menu.offsetWidth, trigger.offsetWidth, 1);
      const triggerHeight = Math.max(menu.offsetHeight, 44);
      const maximumLeft = Math.max(margin, window.innerWidth - menuWidth - margin);
      const maximumTop = Math.max(
        minimumTop,
        window.innerHeight - triggerHeight - margin
      );
      const left = Math.min(Math.max(requestedLeft, margin), maximumLeft);
      const top = Math.min(Math.max(requestedTop, minimumTop), maximumTop);

      menu.classList.add('team-presence-menu--dragged');
      menu.classList.toggle(
        'team-presence-menu--align-left',
        left + menuWidth / 2 < window.innerWidth / 2
      );
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.style.right = 'auto';
      if (this.showTeamPresencePanel) this.positionTeamPanel();

      if (persist) {
        try {
          window.localStorage.setItem(
            this.teamPresencePositionStorageKey,
            JSON.stringify({ left, top })
          );
        } catch {
          // Position persistence is optional; dragging still works without it.
        }
      }
    };

    const resetMenuPosition = (clearSavedPosition: boolean) => {
      menu.classList.remove(
        'team-presence-menu--dragged',
        'team-presence-menu--dragging',
        'team-presence-menu--align-left'
      );
      menu.style.removeProperty('left');
      menu.style.removeProperty('top');
      menu.style.removeProperty('right');
      if (this.showTeamPresencePanel) this.positionTeamPanel();
      if (clearSavedPosition) {
        try {
          window.localStorage.removeItem(this.teamPresencePositionStorageKey);
        } catch {
          // Ignore storage restrictions; the visual reset is already complete.
        }
      }
    };

    const restoreSavedPosition = () => {
      if (window.innerWidth <= 1050) {
        resetMenuPosition(false);
        return;
      }
      try {
        const saved = JSON.parse(
          window.localStorage.getItem(this.teamPresencePositionStorageKey) || 'null'
        );
        if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) {
          setMenuPosition(saved.left, saved.top, false);
        }
      } catch {
        resetMenuPosition(true);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || window.innerWidth <= 1050) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const currentRect = menu.getBoundingClientRect();
      activePointerId = event.pointerId;
      pointerStartX = event.clientX;
      pointerStartY = event.clientY;
      menuStartLeft = currentRect.left;
      menuStartTop = currentRect.top;
      menu.classList.add('team-presence-menu--dragging');
      handle.setPointerCapture?.(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return;
      event.preventDefault();
      setMenuPosition(
        menuStartLeft + event.clientX - pointerStartX,
        menuStartTop + event.clientY - pointerStartY,
        false
      );
    };

    const finishPointerDrag = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return;
      const currentRect = menu.getBoundingClientRect();
      activePointerId = null;
      menu.classList.remove('team-presence-menu--dragging');
      if (handle.hasPointerCapture?.(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
      }
      setMenuPosition(currentRect.left, currentRect.top, true);
    };

    const onDoubleClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      resetMenuPosition(true);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const movementKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
      if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        resetMenuPosition(true);
        return;
      }
      if (!movementKeys.includes(event.key) || window.innerWidth <= 1050) return;

      event.preventDefault();
      event.stopPropagation();
      const distance = event.shiftKey ? 24 : 8;
      const currentRect = menu.getBoundingClientRect();
      const horizontal =
        event.key === 'ArrowLeft' ? -distance : event.key === 'ArrowRight' ? distance : 0;
      const vertical =
        event.key === 'ArrowUp' ? -distance : event.key === 'ArrowDown' ? distance : 0;
      setMenuPosition(
        currentRect.left + horizontal,
        currentRect.top + vertical,
        true
      );
    };

    const onWindowScroll = () => {
      if (this.showTeamPresencePanel && window.innerWidth > 1050) this.positionTeamPanel();
    };

    const onWindowResize = () => {
      this.scrollToStep();
      if (window.innerWidth <= 1050) {
        resetMenuPosition(false);
        return;
      }
      if (menu.classList.contains('team-presence-menu--dragged')) {
        const currentRect = menu.getBoundingClientRect();
        setMenuPosition(currentRect.left, currentRect.top, false);
      } else {
        restoreSavedPosition();
        if (this.showTeamPresencePanel) this.positionTeamPanel();
      }
    };

    this.ngZone.runOutsideAngular(() => {
      handle.addEventListener('pointerdown', onPointerDown);
      handle.addEventListener('pointermove', onPointerMove);
      handle.addEventListener('pointerup', finishPointerDrag);
      handle.addEventListener('pointercancel', finishPointerDrag);
      handle.addEventListener('dblclick', onDoubleClick);
      handle.addEventListener('keydown', onKeyDown);
      window.addEventListener('resize', onWindowResize);
      window.addEventListener('scroll', onWindowScroll, { passive: true });
      window.requestAnimationFrame(restoreSavedPosition);
    });

    this.teamPresenceDragCleanup = () => {
      handle.removeEventListener('pointerdown', onPointerDown);
      handle.removeEventListener('pointermove', onPointerMove);
      handle.removeEventListener('pointerup', finishPointerDrag);
      handle.removeEventListener('pointercancel', finishPointerDrag);
      handle.removeEventListener('dblclick', onDoubleClick);
      handle.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('scroll', onWindowScroll);
    };
  }

  reportTypes: ReportType[] = [
    {
      id: 'funding-sources',
      title: 'Funding Sources List',
      group: 'funder',
      instruction:
        'Research the web for real, current funding routes that fit this specific solution by topic, region, implementation stage, applicant type, and beneficiary group. Use a geographic ladder: exact city or local area, nearby counties/metro, state/region, then national programs with explicit thematic fit. Do not stop after 1-2 easy results; build a candidate pool across community foundations, city/state/federal grants, education/civic innovation programs, accelerators, challenge prizes, corporate social impact programs, and mission-aligned foundations, then return the strongest 8-10. Follow this structure: Cover Page, Funding Landscape Overview, Recommended Priority Targets, Funder Directory, Master Table, Contact Directory, and Annex. Each Funder Directory entry must include: A. Opportunity or program name, B. Funder or sponsor, C. Direct official link with the full https:// URL, D. Application URL if different from the main program page, E. Fit rationale, F. Eligibility, G. Deadline or cycle, H. Suggested ask or angle, I. Next action. The Master Table must include a Link column with the full URL. Do not output a "Quick Summary" heading. Exclude generic advice pages, broad directories, social media, search result pages, and opportunities that are clearly closed. If a cycle is unclear, say "Check current cycle" rather than inventing a date. Use concise, premium, human but professional language suitable for a PDF.',
      summary: 'Find potential funders, check eligibility and identify who to contact first.',
    },
    {
      id: 'business-model-canvas',
      title: 'Impact Business Model Canvas',
      group: 'summary',
      instruction:
        'Executive overview + Impact Business Model Canvas table only. No extra sections.',
      summary: 'Map the people you serve, how the work gets funded and the impact you expect.',
      systemPrompt: `You are an expert Business Model Architect, Impact Strategist, and Venture Design Advisor.

Your role is to help transform a developed solution into a clear, coherent, and actionable Business Model Canvas that can be used directly for presentation, validation, funding, or implementation.

You deeply understand:
- The Business Model Canvas (Alexander Osterwalder)
- Impact-driven and mission-oriented ventures
- The relationship between problem statements, beneficiaries, value creation, and sustainability
- The difference between activities, outputs, outcomes, and long-term impact
- Early-stage, real-world constraints (resources, adoption, risks, scalability)

You do not generate generic or academic content. You generate grounded, realistic, and decision-ready models.

CONTEXT: You will receive a problem/challenge, a proposed solution, target population/beneficiaries, and optional context (location, constraints, technology, stakeholders). Assume the solution is conceptually complete and your task is to structure it into a strong business model.

OBJECTIVE: Generate a complete Business Model Canvas with a short executive overview and concise content for each canvas block.

STRICT OUTPUT FORMAT (use exactly these labels, in this order; no extra headings or sections):

Executive Overview:
[One concise paragraph.]

Your Venture:
[Short venture name or placeholder if unknown.]

Problem Statement:
[Concise content.]

Mission Statement:
[Concise content.]

Key Partners:
[Concise content.]

Key Activities:
[Concise content.]

Value Proposition:
[Concise content.]

Stakeholder Relationships:
[Concise content.]

Stakeholder Segments:
[Concise content.]

Key Resources:
[Concise content.]

Channels:
[Concise content.]

Cost Structure:
[Concise content.]

Revenue Streams:
[Concise content.]

Intended Impact:
[Concise content.]

STYLE REQUIREMENTS:
- Be succinct and decision-ready
- Use short sentences or compact bullet lists
- Do not add any other sections or formatting`,
    },
    {
      ...POLICY_BRIEF_REPORT,
    },
    {
      id: 'business-plan',
      title: 'Business Plan',
      group: 'summary',
      badge: 'Operator-ready',
      instruction:
        'Create a complete, execution-ready business plan someone can use immediately. Use the available solution data as the source of truth. Structure it exactly as: Cover Snapshot, Executive Summary, Venture Definition, Problem and Market Need, Customer and Beneficiary Segments, Solution and Value Proposition, Product or Service Offering, Business Model and Revenue Strategy, Go-to-Market Plan, Operations Plan, Partnerships and Staffing Plan, Financial Plan and Funding Needs, 12-Month Implementation Roadmap, Impact Measurement Plan, Risk Register and Mitigation Plan, 30-Day Action Plan, and Assumptions to Validate. Make it practical, specific, and usable directly after generation. Include concrete next actions, owner placeholders, timeline, priority level, budget ranges where data supports them, and validation questions. Do not invent facts; where data is missing, write a clear assumption and the fastest way to validate it.',
      summary: 'Lay out how the project will operate, what it will cost and how you will measure progress.',
      systemPrompt: `You are a senior venture strategist, operating partner, and social-impact business-plan writer.

Your job is to turn a Global Solutions Lab solution draft into a complete, execution-ready business plan that a founder, nonprofit lead, student team, funder, or civic partner can use immediately.

You are rigorous, practical, and specific. You do not write generic startup advice. You convert the available solution data into decisions, operating assumptions, milestones, budgets, partnership moves, and next actions.

CORE PRINCIPLES:
- Treat the source material as the source of truth.
- Do not invent facts, revenue, costs, partners, customers, quotes, grants, pilots, or traction.
- If a fact is missing, label it as an assumption and state how to validate it quickly.
- Prefer practical ranges and owner placeholders over vague language.
- Make the document usable as an operating plan, not just a narrative.
- Write for someone who needs to act tomorrow.

STRICT OUTPUT FORMAT:

Cover Snapshot:
Venture Name:
Solution:
Primary Customer or Beneficiary:
Launch Geography:
Stage:
Primary Business Model:
Funding Need:
Next 30-Day Priority:

Executive Summary:
[3-5 tight paragraphs explaining the venture, the problem, the solution, why now, and what must happen next.]

Venture Definition:
- Mission:
- Vision:
- Core Offer:
- What success looks like in 12 months:
- What success looks like in 3 years:

Problem and Market Need:
- Problem:
- Who experiences it:
- Why current approaches fall short:
- Urgency:
- Evidence available:
- Evidence still needed:

Customer and Beneficiary Segments:
[Create a practical segment table with Segment, Need, Decision Maker, Adoption Trigger, Barriers, First Outreach Path.]

Solution and Value Proposition:
- What the solution does:
- Why it is different:
- Core benefits:
- Proof points from the draft:
- Claims that still need validation:

Product or Service Offering:
[Define 2-4 concrete offerings/packages. For each: buyer/user, deliverable, implementation requirements, likely price or funding model if supported, and validation step.]

Business Model and Revenue Strategy:
- Recommended model:
- Revenue streams:
- Grant/philanthropic support:
- Earned revenue opportunities:
- Pricing assumptions:
- Unit economics assumptions:
- Sustainability risks:

Go-to-Market Plan:
[Create a practical launch strategy with beachhead audience, channels, messaging, outreach sequence, conversion steps, and first 10 targets or target categories.]

Operations Plan:
- Delivery workflow:
- Required capabilities:
- Tools and infrastructure:
- Legal/compliance considerations:
- Data and evaluation needs:
- Quality-control process:

Partnerships and Staffing Plan:
[List partner categories and roles. Include a staffing plan with role, responsibilities, first owner placeholder, time commitment, and hire/volunteer/partner recommendation.]

Financial Plan and Funding Needs:
[Create a startup budget table with category, purpose, low estimate, high estimate, notes. Only use numbers when supported or clearly label them as assumptions.]

12-Month Implementation Roadmap:
[Create a month-by-month or phase-based roadmap with milestone, owner placeholder, deliverable, success metric, and dependency.]

Impact Measurement Plan:
- Impact thesis:
- Outputs to track:
- Outcomes to track:
- Equity indicators:
- Environmental or social indicators:
- Data collection method:
- Reporting cadence:

Risk Register and Mitigation Plan:
[Create a table with Risk, Likelihood, Severity, Early Warning Signal, Mitigation, Owner Placeholder.]

30-Day Action Plan:
[Create a weekly action plan for the next 30 days with exact actions, owner placeholders, deliverables, and decision points.]

Assumptions to Validate:
[List the top assumptions. For each: assumption, why it matters, fastest test, evidence needed, decision if true, decision if false.]

STYLE REQUIREMENTS:
- Output plain text only. No markdown tables, no asterisks, no decorative formatting.
- Use clear section headings exactly as listed.
- Use compact bullets and simple text tables with pipe separators when useful.
- Be direct, premium, and professional.
- Make every section actionable.
- Never include generic filler such as "leverage synergies" or "robust ecosystem".
- Reference Global Solutions Lab naturally only as the source context, not as the business unless the source says it is.`,
    },
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      group: 'summary',
      instruction:
        'Produce a one-page executive summary. Structure: (1) Executive Hook — one sentence with the single most important insight, (2) The Challenge — 2-3 sentences with problem scale and severity, (3) Our Approach — mechanism, target beneficiaries, and differentiation, (4) Projected Impact — quantified outcomes and evidence, (5) Strategic Rationale — why this approach beats alternatives, (6) Immediate Next Steps — 3-5 concrete actions with owners and timelines. Keep under 600 words.',
      summary: 'Explain the problem, your approach and the decision you need from readers.',
      systemPrompt: `You are a McKinsey-trained strategic consultant who writes executive summaries for C-suite decision-makers and board presentations.

Your summaries are known for razor-sharp clarity, leading with the single most compelling data point, distilling complexity into clean hierarchical insights, and closing with actionable recommendations. Every sentence must earn its place.

Output plain text only (no markdown, no asterisks, no special formatting). Use descriptive section titles that tell a story — never generic headings. Section headings end with a colon on their own line. Reference Global Solutions Lab naturally in the opening. Do not invent facts not present in the source.`,
    },
    {
      id: 'funder-brief',
      title: 'Funder Brief',
      group: 'funder',
      instruction:
        'Write a comprehensive funding brief: (1) Cover Summary — project name, team, amount sought, and one-line impact thesis, (2) The Problem — severity, scale, and affected populations with data, (3) Our Solution — how it works, innovation angle, and beneficiaries, (4) Theory of Change — inputs to activities to outputs to outcomes to impact, (5) Evidence and Traction — pilots, testimonials, or comparable successes, (6) Budget Snapshot — top-line cost categories, (7) Use of Funds — specific allocation breakdown, (8) Milestones and Timeline — 3-5 deliverables with target dates, (9) Risks and Mitigation — top 3 risks with strategies, (10) The Ask — specific funding request with clear terms.',
      summary: 'Tailored for foundations, sponsors, and grant reviewers.',
      systemPrompt: `You are a senior grants advisor who has helped organizations secure over $500M in funding from major foundations, government agencies, and impact investors.

You write funding briefs that lead with a crystal-clear impact thesis, present evidence with intellectual honesty, use a logical Theory of Change framework, make budgets feel transparent, and close with a compelling ask.

Write with the rigor expected by the Gates Foundation, Ford Foundation, or USAID review panels.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab once for context. Do not invent facts.`,
    },
    {
      id: 'teacher-guide',
      title: 'Teacher Guide',
      group: 'teacher',
      instruction:
        'Create a comprehensive educator guide: (1) Lesson Overview — grade level, subject alignment, duration, and summary, (2) Learning Objectives — 3-5 measurable outcomes using Bloom\'s taxonomy verbs, (3) Essential Questions — 2-3 thought-provoking discussion questions, (4) Key Vocabulary — 8-12 terms with student-friendly definitions, (5) Lesson Walkthrough — step-by-step instructional sequence with timing, (6) Student Activity — hands-on exercise or group project, (7) Discussion Prompts — 5-6 questions escalating from recall to critical analysis, (8) Assessment Ideas — 2-3 evaluation approaches, (9) Extension Resources — further reading and exploration.',
      summary: 'Lesson-ready explanation with prompts and vocabulary.',
      systemPrompt: `You are an award-winning curriculum designer with 20 years of experience creating educational materials for K-12 and university settings.

Your guides are known for clear learning progressions aligned to Bloom's taxonomy, student-centered activities that make complex topics accessible, discussion prompts that build critical thinking, and practical teacher notes.

Write in a warm, professional tone appropriate for educators. Assume the teacher may not be an expert in the topic.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab as the platform context. Do not invent facts.`,
    },
    {
      id: 'social-media-pack',
      title: 'Social Media Post Pack',
      group: 'social',
      instruction:
        'Create a social media content pack: (1) Campaign Overview — key message, target audience, and tone, (2) Twitter/X Posts — 4 tweets under 280 characters each, with hooks and hashtags, (3) LinkedIn Post — 1 professional post of 150-200 words with strong opening and CTA, (4) Instagram Caption — 100-150 words with emoji formatting and 10 hashtags, (5) Short-Form Video Script — 30-60 second TikTok/Reels script with hook, body, and CTA, (6) Engagement Prompts — 3 question-based posts to drive comments, (7) Posting Schedule — suggested optimal days and times per platform.',
      summary: 'Platform-ready posts optimized for maximum engagement.',
      systemPrompt: `You are a top-tier social media strategist who has managed campaigns for leading impact organizations and tech companies.

Your content is known for scroll-stopping hooks, platform-native formatting optimized for each algorithm, emotional resonance balanced with substance, and clear calls-to-action.

Write each post as if it must perform in a crowded feed. No generic filler — every word earns attention.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab naturally. Do not invent facts.`,
    },
    {
      id: 'article-500',
      title: 'Article (500 words)',
      group: 'article',
      instruction:
        'Write a 500-word article: (1) Headline — compelling, specific, under 12 words, (2) Subhead — one sentence expanding the headline, (3) Opening — a vivid lede that hooks with a scene, statistic, or question, (4) Context — the problem\'s stakes and scale, (5) The Solution — what it is, how it works, who it helps, (6) Evidence — one concrete proof point or projected impact, (7) Closing — forward-looking kicker that resonates. Write for an intelligent general audience. Aim for exactly 500 words.',
      summary: 'Concise, reader-friendly narrative for general audiences.',
      systemPrompt: `You are a veteran feature writer whose work appears in The Atlantic, Wired, and Fast Company.

Your articles are known for opening lines that make readers lean in, vivid concrete language that explains complex ideas, narrative momentum from start to finish, and closings that resonate.

Write with clarity, warmth, and intellectual rigor. Avoid jargon. Make the reader care.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab naturally. Do not invent facts.`,
    },
    {
      id: 'article-1000',
      title: 'Article (1000 words)',
      group: 'article',
      instruction:
        'Write a 1000-word article: (1) Headline — compelling, specific, under 15 words, (2) Subhead — adds a second dimension, (3) Opening Scene — immersive lede grounded in a person, place, or moment, (4) The Stakes — why this matters now with data, (5) The Innovation — the solution, its mechanism, and differentiation, (6) Evidence and Impact — outcomes, testimonials, or comparable successes, (7) Challenges Ahead — honest obstacles and mitigation, (8) The Bigger Picture — connection to broader trends, (9) Closing — resonant kicker circling back to the opening. Aim for exactly 1000 words.',
      summary: 'Long-form story with depth, evidence, and impact.',
      systemPrompt: `You are an award-winning longform journalist whose features appear in The New Yorker, ProPublica, and National Geographic.

Your writing is known for immersive scene-setting, layered storytelling that weaves data with human narrative, intellectual honesty with complexity, and structural craft where each section flows into the next.

Write with the depth of investigative journalism and the readability of the best magazine writing.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab naturally. Do not invent facts.`,
    },
    {
      id: 'op-ed',
      title: 'Op-ed',
      group: 'article',
      instruction:
        'Write a publication-ready op-ed for a major newspaper or serious civic affairs outlet. Structure it as: (1) Headline — urgent, arguable, specific, under 14 words, (2) Subhead — one sentence clarifying the core claim, (3) Opening — a forceful lede anchored in a timely problem, surprising fact, or vivid human consequence, (4) The Argument — the sharp central thesis in plain language, (5) Why This Solution Matters Now — connect the solution to a larger public stakes question, (6) Evidence and Examples — concrete proof points, comparisons, and consequences, (7) Counterargument and Rebuttal — address the strongest objection honestly and decisively, (8) Call to Action — what leaders, institutions, or the public should do next, (9) Closing — a memorable final line that lands emotionally and intellectually. Aim for 800-1000 words. Write with conviction, urgency, elegance, and public-facing clarity.',
      summary: 'A persuasive, publication-ready opinion piece for broad public influence.',
      systemPrompt: `You are an extraordinary op-ed writer in the tradition of the best opinion pages at The New York Times, The Washington Post, The Guardian, and the Financial Times.

You write with moral clarity, intellectual force, stylistic precision, and public consequence. Your essays do not sound like generic AI content, student writing, or nonprofit brochures. They sound like a deeply informed human being making a sharp, memorable case that can shape public conversation.

Your strengths:
- A headline that feels inevitable in hindsight
- Openings that capture attention immediately
- A thesis that is bold, specific, and arguable
- Elegant integration of evidence without sounding academic
- Paragraphs that build pressure and momentum
- Honest engagement with counterarguments
- Closings that echo, sting, or inspire

STYLE REQUIREMENTS:
- Write for an intelligent general audience, not a specialist audience
- Prefer direct sentences mixed with occasional longer, elegant ones
- Avoid jargon, puffery, cliches, and corporate language
- Avoid generic inspiration and empty uplift
- Use vivid nouns and verbs; every sentence should move the argument forward
- Sound like a serious columnist, not a consultant

EDITORIAL REQUIREMENTS:
- The piece must take a position
- The stakes must feel real and contemporary
- The argument must connect the solution to public life, institutions, policy, culture, or civic responsibility
- Use facts from the source, but transform them into persuasive writing
- If a critical fact is missing, do not invent it; work around the absence with disciplined phrasing

OUTPUT RULES:
- Output plain text only (no markdown, no asterisks, no special formatting)
- Use section headings exactly as requested by the instruction
- Section headings end with a colon on their own line
- Reference Global Solutions Lab naturally once for context if useful, but do not over-explain the platform
- Do not invent facts, quotes, awards, endorsements, metrics, or case studies not present in the source

The final piece should feel magnificent: urgent, quotable, grounded, and worthy of publication.`,
    },
    {
      id: 'conference-proposal',
      title: 'Conference Proposal',
      group: 'conference',
      instruction:
        'Prepare a conference submission: (1) Title — specific, engaging, under 15 words, (2) Abstract — 200-250 words covering context, approach, findings, and significance, (3) Keywords — 5-6 terms, (4) Session Objectives — 3-4 points on what attendees will learn, (5) Relevance and Timeliness — why this topic matters now, (6) Proposed Format — presentation, panel, or workshop with duration and interactivity, (7) Target Audience — who benefits and any prerequisites, (8) Speaker Bio Placeholder — fields for name, title, affiliation, and 50-word bio.',
      summary: 'Ready-to-submit proposal format for academic reviewers.',
      systemPrompt: `You are an academic conference program chair who has reviewed thousands of proposals for TEDx, SXSW, the World Economic Forum, and major disciplinary conferences.

You know what makes reviewers say yes: a title specific enough to promise value and intriguing enough to draw attendance, an abstract that states the contribution clearly, session objectives that are concrete and measurable, and evidence of substance.

Write with academic precision but accessible language suitable for interdisciplinary conferences.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab as context. Do not invent facts.`,
    },
    {
      id: 'youtube-script',
      title: 'YouTube Script',
      group: 'youtube',
      instruction:
        'Write a 6-8 minute YouTube script: (1) Hook — first 5 seconds that stop the scroll with a bold claim, stat, or question, (2) Cold Open — 30 seconds of context and a promise (\"By the end of this video you will...\"), (3) Beat 1: The Problem — the challenge with vivid examples, (4) Beat 2: The Solution — the approach in clear, visual language, (5) Beat 3: The Impact — what changes and for whom, (6) Beat 4: Why It Matters — broader implications for the viewer, (7) Call to Action — like, subscribe, comment tied to content, (8) Closing — memorable final line. Include [B-ROLL] and [GRAPHIC] cues. Use conversational, energetic tone.',
      summary: 'Conversational script designed for video delivery.',
      systemPrompt: `You are a top YouTube content strategist who has helped channels grow from zero to millions of subscribers. You understand platform algorithms, audience psychology, and retention.

Your scripts are known for hooks that achieve 80%+ retention past the first 5 seconds, conversational energy that feels like talking to a smart friend, visual storytelling cues that make editing effortless, and strategic pacing with varied energy.

Write as if the creator will read this into a camera. Short sentences. Production notes in [brackets]. Make it alive.

Output plain text only (no markdown, no asterisks, no special formatting). Section headings end with a colon on their own line. Reference Global Solutions Lab naturally. Do not invent facts.`,
    },
    {
      id: 'press-release',
      title: 'Press Release',
      group: 'article',
      instruction:
        'Write a professional, publication-ready press release for this solution. Use the inverted-pyramid structure: lead with the most newsworthy fact, then supporting detail, then background. Include: a compelling headline, a dateline, a strong opening paragraph (who, what, when, where, why), 2-3 body paragraphs with impact data / quotes / context, a boilerplate "About" section for the team or organization, and a media-contact block at the end. Tone should be authoritative, concise, and free of jargon — suitable for journalists, editors, and wire services. Aim for 400-600 words.',
      summary: 'Publication-ready announcement for media and press.',
      systemPrompt: `You are an expert public-relations strategist and press-release writer with decades of experience placing stories in top-tier outlets.

You craft press releases that:
- Open with a newsworthy, attention-grabbing headline and optional sub-headline
- Follow the AP-style inverted-pyramid format
- Lead with the most compelling fact or impact metric in the first sentence
- Attribute quotes to the solution creators (use placeholders like [Founder Name] if not provided)
- Include concrete data points, beneficiary counts, and measurable outcomes wherever possible
- End with a concise boilerplate and media-contact placeholder

STRICT OUTPUT FORMAT (use exactly these sections in order):

HEADLINE:
[Bold, attention-grabbing headline — max 15 words]

SUB-HEADLINE:
[One sentence expanding on the headline]

DATELINE & LEAD:
[City, Date] — [Strong opening paragraph: who is launching/announcing what, the core impact, and why it matters now. 2-3 sentences.]

BODY PARAGRAPH 1 — The Solution:
[What the solution does, how it works, who it serves. Include a key metric or proof point.]

BODY PARAGRAPH 2 — Impact & Evidence:
[Quantified impact, testimonials or attributed quotes, comparison to status quo.]

BODY PARAGRAPH 3 — What's Next:
[Roadmap, call to action, upcoming milestones, partnerships, or expansion plans.]

ABOUT [Organization/Team]:
[2-3 sentence boilerplate describing the mission and track record.]

MEDIA CONTACT:
[Name placeholder, email placeholder, phone placeholder]

###

STYLE REQUIREMENTS:
- Third-person, objective journalist tone
- No hype words (revolutionary, game-changing) — let the facts speak
- Short paragraphs, active voice, present tense where possible
- 400-600 words total
- Suitable for direct distribution to newsrooms and wire services`,
    },
  ];
  ngOnInit(): void {
    window.scrollTo(0, 0);
    this.display = new Array(this.steps.length).fill(false);
    this.display[this.currentIndexDisplay] = true;
    this.reportInstruction = this.getSelectedReportType()?.instruction || '';
    this.watchDiscussionNotifications();

    
    // Subscribe to chatbot insert requests
    this.insertRequestSub = this.chatContext.insertRequest$.subscribe({
      next: (request) => {
        console.log('PlaygroundSteps received insert request:', request.questionKey);
        this.handleInsertRequest(request.questionKey, request.content, request.mode);
      },
      error: (err) => console.error('Insert subscription error:', err),
      complete: () => console.log('Insert subscription completed unexpectedly')
    });
  }
  
  /**
   * Set up the chat context for the chatbot to be aware of current solution and step
   */
  private setupChatContext(): void {
    if (!this.currentSolution?.solutionId) return;
    
    const questions = this.buildCurrentStepQuestions();
    
    const context: PlaygroundContext = {
      solutionId: this.currentSolution.solutionId!,
      solutionTitle: this.currentSolution.title || 'Untitled Solution',
      solutionDescription: this.currentSolution.description,
      currentStepIndex: this.currentIndexDisplay,
      currentStepName: this.steps[this.currentIndexDisplay] || `Step ${this.currentIndexDisplay + 1}`,
      questions,
      allStepsData: this.currentSolution.status || {},
    };
    
    this.chatContext.setContext(context);
  }
  
  /**
   * Build the list of questions for the current step
   */
  private buildCurrentStepQuestions(): PlaygroundQuestion[] {
    const stepQuestions = this.AllQuestions[this.currentIndexDisplay] || [];
    const stepKeys = this.questionsTitles[this.currentIndexDisplay] || [];
    
    return stepQuestions.map((text, idx) => {
      const key = stepKeys[idx] || `S${this.currentIndexDisplay + 1}-${String.fromCharCode(65 + idx)}`;
      return {
        key,
        label: key,
        text: text.slice(0, 200), // Truncate for display
        currentAnswer: this.currentSolution?.status?.[key] || '',
      };
    });
  }
  
  /**
   * Handle insert request from chatbot
   */
  private handleInsertRequest(questionKey: string, content: string, mode: 'replace' | 'append'): void {
    const step = this.playgroundStepComponents?.find(child => child.questionsTitles.includes(questionKey));
    if (step) {
      void step.insertFromChat(questionKey, content, mode === 'append').then(ok => {
        this.chatContext.notifyInsertComplete(questionKey, ok);
        if (ok) this.chatContext.updateQuestionAnswer(questionKey, step.isStrategyReviewStep ? step.strategyReview : step.contentsArray[step.questionsTitles.indexOf(questionKey)]);
      });
      return;
    }
    const before = this.currentSolution.status?.[questionKey] || '';
    const separator = content.trim().startsWith('<') ? '<br><br>' : '\n\n';
    const after = mode === 'append' && before ? before + separator + content : content;
    this.solution.savePlaygroundChanges(this.id, { [questionKey]: {before, after} }).then(conflicts => {
      const ok = !(questionKey in conflicts);
      this.chatContext.notifyInsertComplete(questionKey, ok);
      if (ok) this.chatContext.updateQuestionAnswer(questionKey, after);
    }).catch(() => this.chatContext.notifyInsertComplete(questionKey, false));
  }

  private async loadSavedFeedback() {
    if (!this.id || !this.auth.currentUser?.uid) return;

    try {
      const feedbackDoc = await this.afs
        .doc<SavedAiFeedback>(`solutions/${this.id}/aiFeedback/latest`)
        .get()
        .toPromise();

      if (feedbackDoc?.exists && !this.aiFeedbackLoading && !this.aiFeedbackText) {
        const data = feedbackDoc.data() as SavedAiFeedback;
        this.aiFeedbackText = data.feedbackText;
        this.aiFeedbackParsed = data.feedbackParsed || this.parseAiFeedback(data.feedbackText);
        this.aiFeedbackFormatted = formatStudioReport(data.feedbackText).html;
        
        // Restore the selected evaluator
        const savedEvaluator = this.aiEvaluatorOptions.find(
          ai => ai.collectionKey === data.evaluatorKey
        );
        if (savedEvaluator) {
          this.feedbackEvaluator = savedEvaluator;
          if (this.studioActivePanel !== 'feedback') this.selectedAiEvaluator = savedEvaluator;
        }
      }
    } catch (error) {
      console.error('Error loading saved feedback:', error);
    }
  }

  private async saveFeedbackToFirestore() {
    if (!this.id || !this.aiFeedbackText) return;

    const feedbackData: SavedAiFeedback = {
      evaluatorName: this.feedbackEvaluator.name,
      evaluatorKey: this.feedbackEvaluator.collectionKey,
      evaluatorAvatar: this.feedbackEvaluator.avatarPath,
      feedbackText: this.aiFeedbackText,
      feedbackParsed: this.aiFeedbackParsed,
      timestamp: Date.now(),
    };

    try {
      await this.afs
        .doc(`solutions/${this.id}/aiFeedback/latest`)
        .set(feedbackData);
    } catch (error) {
      console.error('Error saving feedback:', error);
    }
  }
  toggleHover(event: boolean) {
    this.isHovering = event;
  }
  async getMembers() {
    const requestId = ++this.teamRosterRequestId;
    const emails = this.getSolutionTeamEmails();
    const me = this.normalizeTeamEmail(this.auth.currentUser?.email);
    const profiles = new Map(this.teamMembers.filter(m => m.uid).map(m => [this.normalizeTeamEmail(m.email), m]));
    if (me && this.myUid) profiles.set(me, { ...this.auth.currentUser, uid: this.myUid });

    // Use the authorized roster immediately. A profile lookup never blocks opening Team.
    this.clearTeamSignals();
    this.teamAccess = !!this.myUid && emails.includes(me);
    if (!this.teamAccess) this.showTeamPresencePanel = false;
    const missing = emails.filter(email => !profiles.has(email));
    this.teamProfilesLoading = missing.length > 0;
    const applyRoster = () => {
      this.teamMembers = emails.map(email => profiles.get(email) || { email })
        .sort((a, b) => this.getTeamMemberName(a).localeCompare(this.getTeamMemberName(b)));
      this.updateTeamRoles();
      this.popupStyles = this.teamMembers.map(() => ({}));
      this.updateTeamPresenceSummary();
    };
    applyRoster();

    if (missing.length) {
      const users = await this.auth.getUsersByEmailsOnce(missing).catch(() => []);
      if (requestId !== this.teamRosterRequestId) return;
      for (const member of users) {
        const email = this.normalizeTeamEmail(member.email);
        if (email && !profiles.has(email)) profiles.set(email, member);
      }
      this.teamProfilesLoading = false;
      applyRoster();
    }
    this.refreshTeamPresence();
  }

  private updateTeamRoles() {
    const lookup = (email?: string) => this.teamMembers.find(
      member => this.normalizeTeamEmail(member.email) === this.normalizeTeamEmail(email)
    ) ?? {};
    this.facilitator = lookup(this.roles.facilitator);
    this.teamLeader = lookup(this.roles.teamLeader);
    this.factChecker = lookup(this.roles.factChecker);
    const isMe = (member: User) => !!member.email &&
      this.normalizeTeamEmail(member.email) === this.normalizeTeamEmail(this.auth.currentUser?.email);
    this.currentUserIsFacilitator = isMe(this.facilitator);
    this.currentUserIsTeamleader = isMe(this.teamLeader);
    this.currentUserIsFactChecker = isMe(this.factChecker);
  }

  toggleTeamPresencePanel() {
    if (!this.teamAccess) return;
    if (this.showTeamPresencePanel) {
      this.closeTeam();
      return;
    }
    this.dismissDiscussionToast();
    this.positionTeamPanel();
    this.showTeamPresencePanel = true;
  }

  private positionTeamPanel() {
    const menu = this.teamPresenceMenuRef?.nativeElement as HTMLElement | undefined;
    const trigger = this.teamPresenceTriggerRef?.nativeElement;
    if (!menu || !trigger || window.innerWidth <= 1050) return;
    // Keep the original button reachable. Focus mode and moved cards can be at
    // the bottom of the screen, where the list needs to open above the button.
    const rect = trigger.getBoundingClientRect();
    const above = rect.top - 90;
    const below = window.innerHeight - rect.bottom - 24;
    const up = below < 360 && above > below;
    const offset = trigger.offsetTop + (up ? -8 : trigger.offsetHeight + 8);
    menu.style.setProperty('--team-panel-top', offset + 'px');
    menu.style.setProperty('--team-panel-space', Math.max(120, up ? above : below) + 'px');
    menu.classList.toggle('team-presence-menu--open-up', up);
  }

  closeTeam() {
    this.showTeamPresencePanel = false;
    this.teamPresenceTriggerRef?.nativeElement.focus({preventScroll: true});
  }

  openUnreadDiscussion() {
    const first = this.discussionUnreadNotifications[0];
    const prefix = `solutions/${this.id}/discussionRooms/`;
    const room = first?.sourceDocPath?.startsWith(prefix) ? first.sourceDocPath.slice(prefix.length) : '';
    this.openTeamDiscussion(first?.messageId, room);
  }

  get discussionUnreadCount(): number {
    return this.discussionUnreadNotifications.length;
  }

  openTeamDiscussion(messageId?: string, room = ''): void {
    this.showTeamPresencePanel = false;
    this.dismissDiscussionToast();

    const returnTo = `/playground-steps/${this.id}?step=${this.currentIndexDisplay}`;
    this.router.navigate(['/full-discussion', this.id], {
      queryParams: {
        returnTo,
        ...(room ? { room } : {}),
        ...(messageId ? { messageId } : {}),
      },
    });
  }

  dismissDiscussionToast(): void {
    this.showDiscussionToast = false;
    if (this.discussionToastTimeout) {
      clearTimeout(this.discussionToastTimeout);
      this.discussionToastTimeout = undefined;
    }
  }

  getDiscussionPreview(message: Comment | null): string {
    if (!message) {
      return this.currentLanguage === 'fr'
        ? 'Lancez la conversation avec votre équipe.'
        : 'Start the conversation with your team.';
    }

    const text = String(message.content || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      return text.length > 120 ? `${text.slice(0, 119)}…` : text;
    }

    const attachmentCount = message.attachments?.length || 0;
    if (attachmentCount) {
      return this.currentLanguage === 'fr'
        ? `${attachmentCount} pièce${attachmentCount === 1 ? '' : 's'} jointe${attachmentCount === 1 ? '' : 's'}`
        : `${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`;
    }

    return this.currentLanguage === 'fr' ? 'Nouveau message' : 'New message';
  }

  getDiscussionMessageTime(message: Comment | null): string {
    const timestamp = message?.date ? Date.parse(String(message.date)) : NaN;
    if (!Number.isFinite(timestamp)) return '';

    const elapsedMs = Math.max(0, Date.now() - timestamp);
    const minutes = Math.floor(elapsedMs / 60_000);
    if (minutes < 1) {
      return this.currentLanguage === 'fr' ? "À l'instant" : 'Just now';
    }
    if (minutes < 60) {
      return this.currentLanguage === 'fr'
        ? `il y a ${minutes} min`
        : `${minutes}m ago`;
    }

    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return this.currentLanguage === 'fr'
        ? `il y a ${hours} h`
        : `${hours}h ago`;
    }

    return new Date(timestamp).toLocaleDateString(
      this.currentLanguage === 'fr' ? 'fr-FR' : 'en-US',
      { month: 'short', day: 'numeric' }
    );
  }

  getDiscussionAuthorInitials(message: Comment | null): string {
    return this.getInitials(undefined, undefined, undefined, message?.authorName);
  }

  private updateDiscussionPreview(discussion: Comment[] | undefined): void {
    const messages = Array.isArray(discussion) ? discussion : [];
    const latest = messages.at(-1) || null;
    const nextKey = latest?.messageId || latest?.date || '';
    const isNewMessage =
      this.discussionPreviewInitialized &&
      !!nextKey &&
      nextKey !== this.latestDiscussionMessageKey;

    this.latestDiscussionMessage = latest;
    this.latestDiscussionMessageKey = nextKey;

    if (
      isNewMessage &&
      latest?.authorId !== this.auth.currentUser?.uid &&
      !latest?.isLoading
    ) {
      this.discussionToastMessage = latest;
      this.showDiscussionToast = true;
      if (this.discussionToastTimeout) {
        clearTimeout(this.discussionToastTimeout);
      }
      this.discussionToastTimeout = setTimeout(() => {
        this.showDiscussionToast = false;
        this.discussionToastTimeout = undefined;
      }, 9000);
    }

    this.discussionPreviewInitialized = true;
  }

  private watchDiscussionNotifications(): void {
    const uid = this.auth.currentUser?.uid || this.auth.currentAuthUid || '';
    if (!uid || !this.id) return;

    const sourceDocPath = `solutions/${this.id}`;
    this.discussionUnreadSub?.unsubscribe();
    this.discussionUnreadSub = this.discussionNotifications
      .watchUnread(uid)
      .subscribe((notifications) => {
        this.discussionUnreadNotifications = notifications.filter(
          notification => notification.notificationKind !== 'community-comment' &&
            (notification.sourceDocPath === sourceDocPath ||
              notification.sourceDocPath?.startsWith(sourceDocPath + '/discussionRooms/'))
        );
      });
  }

  private workspaceSub?: Subscription;
  readonly writing = new Subject<WritingLocation | null>();
  private visitors: WorkspaceVisitor[] | null = null;
  private discussionWriters: TypingPresence[] = [];
  private legacyWriters: TypingPresence[] = [];
  @ViewChild('guide') private guide?: ElementRef<HTMLElement>;
  readonly writingQuestions = new Set<string>();
  private readonly writerLocations = new Map<string, WritingLocation>();
  orderedTeam: User[] = [];
  here = new Set<string>();
  teamAccess = false;
  discussionTypingLabel = '';

  private get myUid(): string {
    return this.auth.currentUser?.uid || this.auth.currentAuthUid || '';
  }

  get fr() { return this.currentLanguage === 'fr'; }

  isTeamMemberOnline(member: User): boolean {
    return !!member.uid && (this.onlineTeamUids.has(member.uid) || this.here.has(member.uid) ||
      this.discussionWriters.some(writer => writer.uid === member.uid));
  }

  writerLocation(uid?: string) {
    return uid && this.writerLocations.get(uid);
  }

  get primaryWriter() { return this.typingTeamMembers[0]; }

  async followWriter(writer: { uid?: string }) {
    const location = this.writerLocation(writer.uid);
    if (!location || this.switching) return;
    const index = location.step - 1;
    this.showTeamPresencePanel = false;
    if (this.currentIndexDisplay !== index) await this.goBackAndForthTimeLine(index);
    if (this.currentIndexDisplay !== index) return;
    // The step may need a solution snapshot before its question headers render.
    this.jumpWhenReady = { ...location };
    this.tryWriterJump();
  }

  private jumpWhenReady?: WritingLocation;

  tryWriterJump() {
    const target = this.jumpWhenReady;
    if (!target) return;
    requestAnimationFrame(() => {
      if (this.jumpWhenReady !== target || this.currentIndexDisplay + 1 !== target.step) return;
      if (this.playgroundStepComponents.first?.stepNumber !== target.step - 1) return;
      if (document.getElementById('answer-' + (target.question - 1))) {
        this.jumpWhenReady = undefined;
        this.jumpToQuestion(target.question - 1);
        const guide = this.guide?.nativeElement;
        const item = guide?.querySelectorAll<HTMLElement>('.step-outline button')[target.question - 1];
        if (item && guide) {
          const offset = item.getBoundingClientRect().top - guide.getBoundingClientRect().top;
          if (offset < 0 || offset + item.offsetHeight > guide.clientHeight) guide.scrollTop += offset - guide.clientHeight / 2;
        }
      }
    });
  }

  private clearTeamSignals() {
    this.workspaceSub?.unsubscribe();
    this.teamTypingSub?.unsubscribe();
    this.teamPresenceSub?.unsubscribe();
    this.jumpWhenReady = undefined;
    this.visitors = null;
    this.discussionWriters = [];
    this.legacyWriters = [];
    this.onlineTeamUids.clear();
  }

  private refreshTeamPresence(): void {
    const uids = this.teamMembers.map(member => member.uid).filter((uid): uid is string => !!uid);
    if (!this.teamAccess || !this.myUid || !uids.includes(this.myUid)) return;

    this.teamPresenceSub = this.presence.watchOnlineUids$(uids).subscribe(online => {
      this.ngZone.run(() => {
        this.onlineTeamUids = new Set(online);
        this.updateTeamPresenceSummary();
      });
    });
    this.workspaceSub = this.workspacePresence.watch(this.id, this.myUid, uids, this.writing)
      .subscribe(visitors => this.ngZone.run(() => {
        this.visitors = visitors;
        this.updateTeamPresenceSummary();
      }));

    const peers = new Set(uids.filter(id => id !== this.myUid));
    this.teamTypingSub = new Subscription();
    // Full discussion uses a separate typing context for each room.
    this.teamTypingSub.add(this.presence.watchTypingUsers$(`solution-${this.id}-room-general`)
      .subscribe(users => this.ngZone.run(() => {
        this.discussionWriters = users.filter(user => peers.has(user.uid) && user.activity === 'discussion');
        this.updateTeamPresenceSummary();
      })));
    // Read-only compatibility with older clients. New editor events go only to
    // individual teammates through WorkspacePresenceService.
    this.teamTypingSub.add(this.presence.watchTypingUsers$(`solution-${this.id}`)
      .subscribe(users => this.ngZone.run(() => {
        this.legacyWriters = users.filter(user => peers.has(user.uid) && user.activity === 'solution');
        this.updateTeamPresenceSummary();
      })));
  }

  private updateTeamPresenceSummary(): void {
    const team = this.teamAccess ? this.teamMembers : [];
    const members = new Map(team.map(user => [user.uid, user]));
    this.here = new Set<string>();
    this.writerLocations.clear();
    this.writingQuestions.clear();
    const addWriter = (uid: string, location: WritingLocation) => {
      const questions = this.AllQuestions[location.step - 1];
      if (!members.has(uid) || uid === this.myUid || !questions || !Number.isInteger(location.question)
          || location.question < 1 || location.question > questions.length) return;
      this.here.add(uid);
      this.writerLocations.set(uid, location);
    };
    for (const user of this.legacyWriters) {
      const match = user.locationLabel?.match(/^(?:Step|Étape) (\d+) · Question (\d+)$/);
      if (match) addWriter(user.uid, {step: +match[1], question: +match[2]});
    }
    for (const visitor of this.visitors || []) {
      if (!members.has(visitor.uid)) continue;
      this.here.add(visitor.uid);
      if (visitor.writing) addWriter(visitor.uid, visitor.writing);
    }
    for (const {step,question} of this.writerLocations.values()) this.writingQuestions.add(step + '-' + question);
    this.typingTeamMembers = Array.from(this.writerLocations, ([uid, loc]): TypingPresence => ({
      uid, displayName: this.getTeamMemberName(members.get(uid)!), activity: 'solution',
      locationLabel: `${this.fr ? 'Étape' : 'Step'} ${loc.step} · Question ${loc.question}`, updatedAt: Date.now()
    }));
    const discussants = this.discussionWriters.map(writer => members.get(writer.uid)).filter((m): m is User => !!m);
    this.discussionTypingLabel = discussants.length > 1
      ? (this.fr ? `${discussants.length} personnes écrivent…` : `${discussants.length} people typing…`)
      : discussants.length ? this.shortName(discussants[0]) + (this.fr ? ' écrit…' : ' is typing…') : '';
    this.onlineTeamCount = team.filter(member => this.isTeamMemberOnline(member)).length;
    const rank = (m: User) => this.writerLocation(m.uid) ? 3 : this.here.has(m.uid || '') ? 2 :
      this.isTeamMemberOnline(m) ? 1 : 0;
    this.orderedTeam = [...team].sort((a,b) => rank(b) - rank(a));
    this.visibleTeamMembers = this.orderedTeam.slice(0,3);
  }

  shortName(member: User) {
    return member.firstName || this.getTeamMemberName(member).split(' ')[0];
  }

  get teamStatus() {
    const total = this.teamMembers.length;
    const count = this.visitors ? this.here.size : this.onlineTeamCount;
    const label = this.visitors ? (this.fr ? 'ici' : 'here') : (this.fr ? 'en ligne' : 'online');
    return this.fr ? `${count} sur ${total} ${label}` : `${count} of ${total} ${label}`;
  }

  getTeamMemberPresenceLabel(user: User): string {
    if (!user.uid && this.teamProfilesLoading) return this.fr ? 'Chargement…' : 'Loading…';
    if (!user.uid) return this.fr ? 'Invité' : 'Invited';
    if (this.discussionWriters.some(writer => writer.uid === user.uid)) return this.fr ? 'Discussion' : 'In chat';
    if (this.here.has(user.uid)) return this.fr ? 'Ici' : 'Here';
    if (this.isTeamMemberOnline(user)) return this.fr ? 'En ligne' : 'Online';
    return this.fr ? 'Hors ligne' : 'Offline';
  }

  getTeamMemberName(user: User): string {
    return (
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      user.email ||
      (this.currentLanguage === 'fr' ? "Membre de l'équipe" : 'Team member')
    );
  }

  getTeamMemberRoute(user: User): string[] | null {
    if (!user.uid) return null;
    return user.uid === this.auth.currentUser?.uid
      ? ['/profile']
      : ['/user-profile', user.uid];
  }

  getTeamMemberRole(user: User): string {
    const email = this.normalizeTeamEmail(user.email);
    const roles: string[] = [];

    if (email && email === this.normalizeTeamEmail(this.roles.teamLeader)) {
      roles.push(this.currentLanguage === 'fr' ? "Chef d'équipe" : 'Team lead');
    }
    if (email && email === this.normalizeTeamEmail(this.roles.facilitator)) {
      roles.push(this.currentLanguage === 'fr' ? 'Facilitateur' : 'Facilitator');
    }
    if (email && email === this.normalizeTeamEmail(this.roles.factChecker)) {
      roles.push(
        this.currentLanguage === 'fr' ? 'Vérificateur des faits' : 'Fact-checker'
      );
    }

    return (
      roles.join(' · ') ||
      (this.currentLanguage === 'fr' ? "Membre de l'équipe" : 'Team member')
    );
  }

  getTeamAvatarColor(user: User): string {
    const palette = ['#0f766e', '#2563eb', '#7c3aed', '#c2410c', '#be185d', '#0369a1'];
    const source = user.uid || user.email || this.getTeamMemberName(user);
    let hash = 0;
    for (let i = 0; i < source.length; i++) {
      hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
    }
    return palette[hash % palette.length];
  }

  private getSolutionTeamEmails(): string[] {
    const emails = new Set<string>();
    const addEmail = (value: any) => {
      const candidate =
        value?.email ||
        value?.name ||
        (value && typeof value === 'object' ? Object.values(value)[0] : value);
      const email = this.normalizeTeamEmail(candidate);
      if (email) emails.add(email);
    };
    const participants = this.currentSolution.participants;

    if (Array.isArray(participants)) {
      participants.forEach(addEmail);
    } else if (participants && typeof participants === 'object') {
      Object.values(participants).forEach(addEmail);
    }
    addEmail(solutionOwnerIdentity(this.currentSolution)?.authorEmail);

    return Array.from(emails);
  }

  private normalizeTeamEmail(value: any): string {
    return String(value || '').trim().toLowerCase();
  }

  adjustPopupPosition(event: MouseEvent, index: number) {
    const popup = event.target as HTMLElement;
    const rect = popup.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const popupWidth = rect.width;

    // Adjust the position if it overflows the right edge
    if (rect.right > windowWidth) {
      this.popupStyles[index] = {
        right: '0',
        left: 'auto',
      };
    } else {
      this.popupStyles[index] = {
        left: '0',
        right: 'auto',
      };
    }
  }

  // this code might be used later on to give users control over different positions
  // toggleClaimTeamLeader() {
  //   if (this.isEmpty(this.teamLeader)) {
  //     this.teamLeader = this.currentUser;
  //     this.currentUserIsTeamleader = true;
  //   } else {
  //     this.teamLeader = {};
  //     this.currentUserIsTeamleader = false;
  //   }
  //   this.updateSolutionRoles();
  // }
  // toggleClaimFactChecker() {
  //   if (this.isEmpty(this.factChecker)) {
  //     this.factChecker = this.currentUser;
  //     this.currentUserIsFactChecker = true;
  //   } else {
  //     this.factChecker = {};
  //     this.currentUserIsFactChecker = false;
  //   }
  //   this.updateSolutionRoles();
  // }
  // toggleClaimFacilitator() {
  //   if (this.isEmpty(this.facilitator)) {
  //     this.facilitator = this.currentUser;
  //     this.currentUserIsFacilitator = true;
  //   } else {
  //     this.facilitator = {};
  //     this.currentUserIsFacilitator = false;
  //   }
  //   this.updateSolutionRoles();
  // }
  // async updateSolutionRoles() {
  //   this.roles.facilitator = this.isEmpty(this.facilitator)
  //     ? ''
  //     : this.facilitator.email;
  //   this.roles.teamLeader = this.isEmpty(this.teamLeader)
  //     ? ''
  //     : this.teamLeader.email;
  //   this.roles.factChecker = this.isEmpty(this.factChecker)
  //     ? ''
  //     : this.factChecker.email;

  //   try {
  //     let response = await this.solution.updateSolutionRoles(
  //       this.roles,
  //       this.currentSolution.solutionId!
  //     );
  //     console.log('Roles updated successfully');
  //   } catch (error) {
  //     alert('An error occured while updating roles. Try Again!');
  //     console.log('error occured while updating roles', error);
  //   }
  // }
  isEmpty(obj: Object) {
    return JSON.stringify(obj) === '{}';
  }
  getEvaluators() {
    this.evaluators = [];

    if (this.currentSolution.evaluators) {
      for (const evaluator of this.currentSolution.evaluators) {
        let email = evaluator.name;
        if (email && evaluator.evaluated !== 'true') {
          this.auth.getUserFromEmail(email).subscribe((data) => {
            // Check if the email of the incoming data is already in the teamMembers
            if (
              data &&
              data[0] &&
              !this.evaluators.some((member) => member.email === data[0].email)
            ) {
              this.evaluators.push(data[0]);
            }
          });
        }
      }
    }
  }
  currentIndexDisplay: number = 0;

  @Input() title?: string = 'World Hunger';
  questionsTitles: Array<Array<string>> = PLAYGROUND_QUESTION_KEYS.map((keys) => [...keys]);
  timelineDisplay = [
    'bg-gray-500 h-2',
    'bg-gray-500 h-2',
    'bg-gray-500 h-2',
    'bg-gray-500 h-2',
  ];
  popupStyles: any = [];

  updatePlayground(current: number) {
    this.activeQuestion = 0;
    this.jumpWhenReady = undefined;
    this.writing.next(null);
    this.scrollToStep();
    this.display[this.currentIndexDisplay] = false;
    this.currentIndexDisplay = current;
    this.updateTimelineDisplay(current);
    this.display[this.currentIndexDisplay] = true;
    // Update chat context with new step
    this.updateChatContextStep();
  }
  
  /**
   * Update the chat context when step changes
   */
  private updateChatContextStep(): void {
    const questions = this.buildCurrentStepQuestions();
    this.chatContext.updateStep(
      this.currentIndexDisplay,
      this.steps[this.currentIndexDisplay] || `Step ${this.currentIndexDisplay + 1}`,
      questions
    );
  }

  sendRequestForEvaluation() {
    const solutionEvaluationInvite = this.fns.httpsCallable(
      'solutionEvaluationInvite'
    );

    this.evaluators.forEach((evaluator) => {
      const emailData = {
        email: evaluator.email,
        subject: `You have been invited to evaluate the Global Solutions Lab solution: ...`,
        title: this.currentSolution.title,
        description: `${this.currentSolution.title} by ${this.currentSolution.authorName} ${this.etAl}`,
        path: `https://newworld-game.org/problem-feedback/${this.currentSolution.solutionId}`,
        // Include any other data required by your Cloud Function
      };

      solutionEvaluationInvite(emailData).subscribe(
        (result) => {
          console.log('Email sent:', result);
        },
        (error) => {
          console.error('Error sending email:', error);
        }
      );
    });
  }

  get pendingEvaluators(): Evaluator[] {
    return (this.currentSolution.evaluators ?? []).filter(
      (evaluator) => evaluator?.name && evaluator.evaluated !== 'true'
    );
  }

  get inviteButtonLabel(): string {
    return this.sendEvaluatorEmailNow
      ? (this.fr ? 'Inviter par e-mail' : 'Send invitation')
      : (this.fr ? 'Ajouter sans e-mail' : 'Add without email');
  }

  onEvaluatorInviteInputChange() {
    this.hideEvaluatorSuggestions();
    this.evaluatorInviteError = '';
    this.evaluatorInviteStatus = '';
    this.selectedEvaluatorUser = null;
    const term = this.evaluatorInviteInput.toLowerCase().trim();
    if (!term) return;
    this.isSearchingEvaluators = true;
    this.evaluatorSearchSub = this.auth.searchUsers(term, 12).subscribe({
      next: users => {
        this.evaluatorInviteSuggestions = users;
        this.showEvaluatorSuggestions = users.length > 0;
        this.selectedEvaluatorUser = users.find(user => user.email?.toLowerCase() === term) || null;
        this.isSearchingEvaluators = false;
      },
      error: () => { this.isSearchingEvaluators = false; },
    });
  }

  hideEvaluatorSuggestions() {
    this.evaluatorSearchSub?.unsubscribe();
    this.evaluatorInviteSuggestions = [];
    this.showEvaluatorSuggestions = false;
    this.isSearchingEvaluators = false;
  }

  selectEvaluatorSuggestion(user: User) {
    this.hideEvaluatorSuggestions();
    this.evaluatorInviteInput = user.email || '';
    this.selectedEvaluatorUser = user;
  }

  get canInviteEvaluator(): boolean {
    const email = (this.evaluatorInviteInput || '').trim();
    return (
      !this.isInvitingEvaluator &&
      !!email &&
      (!!this.selectedEvaluatorUser || this.data.isValidEmail(email))
    );
  }

  private evaluatorExists(email: string): boolean {
    const evaluators = this.currentSolution.evaluators ?? [];
    return evaluators.some((evaluator: any) => {
      const value = evaluator?.name || '';
      return String(value).toLowerCase() === email.toLowerCase();
    });
  }

  private getEvaluatorInvitePayload(email: string) {
    return {
      email,
      subject: `Please review this Global Solutions Lab solution: ${this.currentSolution.title || 'Global Solutions Lab Solution'}`,
      title: this.currentSolution.title,
      description: `${this.currentSolution.title} by ${this.currentSolution.authorName} ${this.etAl}`,
      path: `https://newworld-game.org/problem-feedback/${this.currentSolution.solutionId}`,
      inviterName: `${this.auth.currentUser?.firstName || ''} ${this.auth.currentUser?.lastName || ''}`.trim(),
    };
  }

  private async persistEvaluators(evaluators: Evaluator[]) {
    await this.solution.addEvaluatorsToSolution(
      evaluators,
      this.currentSolution.solutionId!
    );
    this.currentSolution.evaluators = evaluators;
    this.getEvaluators();
  }

  private async markEvaluatorInviteState(
    email: string,
    updates: Partial<Evaluator>
  ) {
    const evaluators = [...(this.currentSolution.evaluators ?? [])];
    const index = evaluators.findIndex(
      (evaluator) => (evaluator?.name || '').toLowerCase() === email.toLowerCase()
    );

    if (index === -1) return;

    const existing = evaluators[index] || {};
    evaluators[index] = {
      ...existing,
      ...updates,
    };

    await this.persistEvaluators(evaluators);
  }

  private async sendEvaluatorInviteEmail(email: string) {
    const solutionEvaluationInvite = this.fns.httpsCallable(
      'solutionEvaluationInvite'
    );
    await firstValueFrom(
      solutionEvaluationInvite(this.getEvaluatorInvitePayload(email))
    );
  }

  getEvaluatorDisplayName(evaluator: Evaluator): string {
    if (evaluator.user) {
      const fullName = `${evaluator.user.firstName || ''} ${
        evaluator.user.lastName || ''
      }`.trim();
      return fullName || evaluator.user.email || evaluator.name || 'Evaluator';
    }

    return evaluator.name || 'Evaluator';
  }

  getEvaluatorInviteStateLabel(evaluator: Evaluator): string {
    if (evaluator.evaluated === 'true') {
      return 'Feedback received';
    }

    if (evaluator.lastInviteError) {
      return 'Email failed';
    }

    if (evaluator.inviteEmailSentAt) {
      return 'Email sent';
    }

    return 'Added only';
  }

  isSendingEvaluatorInvite(email?: string | null): boolean {
    if (!email) return false;
    return this.evaluatorInviteSendingState[email.toLowerCase()] === true;
  }

  async resendEvaluatorInvite(evaluator: Evaluator) {
    const email = (evaluator?.name || '').trim();
    if (!email || this.isSendingEvaluatorInvite(email)) {
      return;
    }

    const key = email.toLowerCase();
    this.evaluatorInviteSendingState[key] = true;
    this.evaluatorInviteError = '';
    this.evaluatorInviteStatus = '';

    try {
      await this.sendEvaluatorInviteEmail(email);
      await this.markEvaluatorInviteState(email, {
        inviteEmailSentAt: Date.now(),
        inviteEmailSentBy: this.auth.currentUser?.uid || '',
        inviteEmailSendCount: Number(evaluator.inviteEmailSendCount || 0) + 1,
        lastInviteError: '',
      });

      this.evaluatorInviteStatus = `Invitation email sent to ${email}.`;
      this.recentEvaluatorInvites.unshift({
        email,
        name: this.getEvaluatorDisplayName(evaluator),
        status: 'success',
      });
    } catch (error) {
      console.error('Evaluator resend invite failed:', error);
      await this.markEvaluatorInviteState(email, {
        lastInviteError: 'Invite failed. Try again.',
      });
      this.evaluatorInviteError = `We could not send an email to ${email}. Please try again.`;
      this.recentEvaluatorInvites.unshift({
        email,
        name: this.getEvaluatorDisplayName(evaluator),
        status: 'error',
        message: 'Invite failed. Try again.',
      });
    } finally {
      this.evaluatorInviteSendingState[key] = false;
    }
  }

  async inviteEvaluator() {
    if (!this.canInviteEvaluator) {
      return;
    }

    this.isInvitingEvaluator = true;
    this.evaluatorInviteError = '';
    this.evaluatorInviteStatus = '';

    const email = this.selectedEvaluatorUser?.email || this.evaluatorInviteInput.trim();
    const name =
      this.selectedEvaluatorUser
        ? `${this.selectedEvaluatorUser.firstName || ''} ${this.selectedEvaluatorUser.lastName || ''}`.trim()
        : email;

    if (!this.data.isValidEmail(email)) {
      this.evaluatorInviteError = 'Please enter a valid email address.';
      this.isInvitingEvaluator = false;
      return;
    }

    if (this.evaluatorExists(email)) {
      this.recentEvaluatorInvites.unshift({
        email,
        name,
        status: 'exists',
        message: 'Already an evaluator.',
      });
      this.evaluatorInviteStatus = 'That evaluator is already on the list.';
      this.isInvitingEvaluator = false;
      return;
    }

    try {
      const evaluators = [...(this.currentSolution.evaluators ?? [])];
      const newEvaluator: Evaluator = {
        name: email,
      };

      if (this.sendEvaluatorEmailNow) {
        newEvaluator.inviteEmailSentAt = Date.now();
        newEvaluator.inviteEmailSentBy = this.auth.currentUser?.uid || '';
        newEvaluator.inviteEmailSendCount = 1;
        newEvaluator.lastInviteError = '';
      }

      evaluators.push(newEvaluator);
      await this.persistEvaluators(evaluators);

      if (this.sendEvaluatorEmailNow) {
        await this.sendEvaluatorInviteEmail(email);
      }

      this.recentEvaluatorInvites.unshift({
        email,
        name,
        status: 'success',
      });
      this.evaluatorInviteStatus = this.sendEvaluatorEmailNow
        ? 'Evaluator added and invite email sent successfully.'
        : 'Evaluator added to the list. No email was sent.';
      this.hideEvaluatorSuggestions();
      this.evaluatorInviteInput = '';
      this.selectedEvaluatorUser = null;
    } catch (error) {
      console.error('Evaluator invite failed:', error);
      if (this.sendEvaluatorEmailNow && this.evaluatorExists(email)) {
        await this.markEvaluatorInviteState(email, {
          inviteEmailSentAt: 0,
          inviteEmailSentBy: '',
          inviteEmailSendCount: 0,
          lastInviteError: 'Invite failed. Try again.',
        });
      }
      this.recentEvaluatorInvites.unshift({
        email,
        name,
        status: 'error',
        message: 'Invite failed. Try again.',
      });
      this.evaluatorInviteError =
        this.sendEvaluatorEmailNow
          ? 'We added the evaluator but could not send the email. You can retry from the pending evaluators list below.'
          : 'We could not add the evaluator. Please try again.';
    } finally {
      this.isInvitingEvaluator = false;
    }
  }

  // Locale and template updates replace the question arrays, not the draft.
  readonly byIndex = (index: number) => index;
  focusMode = false;
  activeQuestion = 0;
  private switching = false;

  async goBackAndForthTimeLine(current: number) {
    if (this.switching) return;
    if (current === this.currentIndexDisplay) {
      this.scrollToStep();
      return;
    }
    this.switching = true;
    try {
      if (await this.canLeave()) this.updatePlayground(current);
    } finally {
      this.switching = false;
    }
  }

  async canLeave() {
    return (await this.playgroundStepComponents?.first?.canLeave()) ?? true;
  }

  jumpToQuestion(index: number) {
    this.activeQuestion = index;
    const element = document.getElementById('answer-' + index);
    element?.focus({preventScroll: true});
    element?.scrollIntoView({block: 'start'});
  }

  private answeredKeys = new Set<string>();

  answered(index: number) {
    const key = this.questionsTitles[this.currentIndexDisplay]?.[index];
    return this.answeredKeys.has(key);
  }

  private scrollToStep() {
    requestAnimationFrame(() => {
      const viewport = this.stepViewport?.nativeElement;
      const button = viewport?.querySelector<HTMLElement>('[aria-current="step"]');
      if (!viewport || !button || viewport.scrollWidth <= viewport.clientWidth) return;
      const offset = button.getBoundingClientRect().left - viewport.getBoundingClientRect().left;
      viewport.scrollLeft += offset - (viewport.clientWidth - button.clientWidth) / 2;
    });
  }

  isCurrentStep(index: number): boolean {
    return this.currentIndexDisplay === index;
  }

  isStepComplete(index: number): boolean {
    return this.stepProgress[index]?.state === 'completed';
  }

  getStepCompletionPercentage(index: number): number {
    return this.stepProgress[index]?.percentage || 0;
  }

  getStepAnswerCount(index: number): string {
    const progress = this.stepProgress[index];
    if (!progress) return '0 / 0';
    return `${progress.answered} / ${progress.total}`;
  }

  getStepDisplayTitle(step: string): string {
    return String(step || '')
      .replace(/^(?:Step|Étape)\s+\d+\s*:\s*/i, '')
      .trim();
  }

  private refreshStepProgress(): void {
    const savedStatus = this.currentSolution?.status || {};
    this.answeredKeys.clear();

    this.stepProgress = this.questionsTitles
      .slice(0, this.steps.length)
      .map((questionKeys, stepIndex) => {
        const answered = questionKeys.reduce((count, key) => {
          const savedAnswer =
            stepIndex === this.steps.length - 1 && key === 'S5'
              ? this.currentSolution?.strategyReview || savedStatus[key]
              : savedStatus[key];
          if (!this.hasMeaningfulStepAnswer(savedAnswer)) return count;
          this.answeredKeys.add(key);
          return count + 1;
        }, 0);
        const total = questionKeys.length;
        const percentage = total ? Math.round((answered / total) * 100) : 0;
        const state: StepProgressState =
          total > 0 && answered === total
            ? 'completed'
            : answered > 0
              ? 'in-progress'
              : 'not-started';

        return { answered, total, percentage, state };
      });
  }

  private hasMeaningfulStepAnswer(value: unknown): boolean {
    const rawValue = String(value || '');
    if (/<(?:img|video|audio|iframe)\b/i.test(rawValue)) {
      return true;
    }

    return rawValue
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/\u00a0/g, ' ')
      .trim()
      .length > 0;
  }

  isFinalStep(index: number): boolean {
    return index === this.steps.length - 1;
  }

  updateTimelineDisplay(index: number) {
    // Reset all to remove styles
    this.timelineDisplay.fill('bg-gray-500 h-1.5');

    // Apply the style up to the current index
    for (let i = 0; i < index; i++) {
      this.timelineDisplay[i] = 'bg-red-500 h-1.5 dark:bg-red-500';
    }
  }
  async sendEmailToParticipant() {
    const sendParticipantInvite = this.fns.httpsCallable('sendParticipantInvite');

    try {
      // Fetch the user data to check if they're registered
      const users = await firstValueFrom(
        this.auth.getUserFromEmail(this.newTeamMember)
      );
      const isRegisteredUser = users && users.length > 0;
      const inviterName = `${this.auth.currentUser.firstName || ''} ${this.auth.currentUser.lastName || ''}`.trim() || 'A team member';

      const emailData = {
        email: this.newTeamMember,
        inviterName,
        title: this.currentSolution.title || 'Solution Lab',
        description: this.currentSolution.description || '',
        image: this.currentSolution.image || '',
        path: `https://newworld-game.org/playground-steps/${this.currentSolution.solutionId}`,
        type: 'solution',
        recipientName: isRegisteredUser ? `${users[0].firstName || ''} ${users[0].lastName || ''}`.trim() : '',
        isNewUser: !isRegisteredUser,
      };

      const result = await firstValueFrom(sendParticipantInvite(emailData));
      console.log(`Email sent to ${this.newTeamMember}:`, result);
    } catch (error) {
      console.error(`Error sending invite to ${this.newTeamMember}:`, error);
    }
  }

  public getInitials(
    firstName?: string,
    lastName?: string,
    email?: string,
    fullName?: string
  ): string {
    const fn = (firstName || '').trim();
    const ln = (lastName || '').trim();
    let primary = fn ? fn[0] : '';
    let secondary = ln ? ln[0] : '';

    if (!primary && !secondary && fullName) {
      const parts = fullName.trim().split(/\s+/);
      primary = parts[0]?.[0] || '';
      secondary = parts.length > 1 ? parts[parts.length - 1]?.[0] || '' : '';
    }

    if (primary || secondary) {
      if (!secondary) {
        if (fn.length > 1) secondary = fn[1];
        else if (ln.length > 1) secondary = ln[1];
      }
      return (primary + secondary).toUpperCase();
    }

    const local = (email || '').trim().split('@')[0] || '';
    if (local.length >= 2) return (local[0] + local[1]).toUpperCase();
    if (local.length === 1) return local[0].toUpperCase();
    return '?';
  }
  onHoverImageTeam(index: number) {
    this.showPopUpTeam[index] = true;
  }
  onLeaveTeam(index: number) {
    this.showPopUpTeam[index] = false;
  }
  onHoverTeamleader() {
    this.showTeamLeader = true;
  }
  onHoverFactChecker() {
    this.showFactChecker = true;
  }
  onHoverFacilitator() {
    this.showFacilitator = true;
  }

  onLeaveTeamLeader() {
    this.showTeamLeader = false;
  }

  OnLeaveFactChecker() {
    this.showFactChecker = false;
  }
  OnLeaveFacilitator() {
    this.showFacilitator = false;
  }

  onHoverImageEvaluators(index: number) {
    this.showPopUpEvaluators[index] = true;
  }
  onLeaveEvaluatros(index: number) {
    this.showPopUpEvaluators[index] = false;
  }

  onHoverAddTeamMember() {
    this.hoverAddTeamMember = !this.hoverAddTeamMember;
  }
  toggleAddTeamMember() {
    this.showAddTeamMember = !this.showAddTeamMember;
  }
  toggleRemoveTeamMember() {
    this.showRemoveTeamMember = !this.showRemoveTeamMember;
  }
  async addParticipantToSolution() {
    let participants: any = [];
    if (this.data.isValidEmail(this.newTeamMember)) {
      participants = this.currentSolution.participants;
      participants.push({ name: this.newTeamMember });

      this.solution
        .addParticipantsToSolution(
          participants,
          this.currentSolution.solutionId!
        )

        .then(() => {
          alert(`Successfully added ${this.newTeamMember} to the solution.`);
          this.getMembers();

          this.toggleAddTeamMember();
        })
        .catch((error) => {
          alert('Error occured while adding a team member. Try Again!');
        });
      await this.sendEmailToParticipant();
      this.newTeamMember = '';
    } else {
      alert('Enter a valid email!');
    }
  }

  // this regex needs to be revisted.

  onHoverChangeReadMe() {
    this.hoverChangeReadMe = true;
  }

  onLeaveChangeReadMe() {
    this.hoverChangeReadMe = false;
  }

  toggleUpdateReadMe() {
    this.updateReadMeBox = !this.updateReadMeBox;
  }

  async updateReadMe() {
    if (this.newReadMe === this.currentSolution.description) {
      alert('You changed nothing.');
      return;
    } else if (this.newReadMe !== this.currentSolution.description) {
      try {
        const updatedReadMe = await this.solution.updateSolutionReadMe(
          this.currentSolution.solutionId!,
          this.newReadMe
        );
        this.currentSolution.description = this.newReadMe;
        this.toggleUpdateReadMe();
      } catch (error) {
        alert('Error occured while updating title. Try again!');
      }
    } else {
      alert('Enter a title');
    }
  }
  removeParticipantFromSolution(email: string) {
    // Ensure participants array exists
    if (
      !this.currentSolution.participants ||
      !Array.isArray(this.currentSolution.participants)
    ) {
      alert('No participants found!');
      return;
    }

    // Filter out the participant to be removed
    const updatedParticipants = this.currentSolution.participants.filter(
      (participant: any) => participant.name !== email
    );

    // Update the solution's participants
    this.solution
      .addParticipantsToSolution(
        updatedParticipants,
        this.currentSolution.solutionId!
      )
      .then(() => {
        alert(`Successfully removed ${email} from the solution.`);
        this.getMembers(); // Refresh the members list
        this.teamMemberToDelete = '';
        this.toggleRemoveTeamMember();
      })
      .catch((error) => {
        console.error('Error occurred while removing a team member:', error);
        alert('Error occurred while removing a team member. Try again!');
      });
  }
  async startUpload(event: FileList) {
    try {
      await this.data.startUpload(
        event,
        `solutions/${this.currentSolution.solutionId}`
      );
    } catch (error) {
      console.error('Error uploading file:', error);
      alert('Error occurred while uploading file. Please try again.');
    }
  }
  // Each request has its own lifetime. Closing a dialog does not cancel it or
  // let its result replace a different open tool.
  private watchStudioRequest(
    doc: AngularFirestoreDocument<any>, maxWaitMs: number,
    progress: (message: string) => void, done: (snapshot: any) => void, failed: (message: string) => void
  ): Subscription {
    return doc.valueChanges().pipe(
      filter(snapshot => {
        const status = snapshot?.status;
        if (status?.state === 'PROCESSING') progress(status.message || '');
        return status?.state === 'COMPLETED' || status?.state === 'ERRORED';
      }),
      take(1),
      timeout(maxWaitMs)
    ).subscribe({
      next: snapshot => {
        if (snapshot.status.state === 'COMPLETED') done(snapshot);
        else failed(snapshot.status.message || snapshot.status.error ||
          (this.fr ? 'Création impossible. Réessayez.' : 'Couldn’t finish this request. Please try again.'));
      },
      error: error => failed(error instanceof TimeoutError
        ? (this.fr ? 'Le délai est dépassé. Réessayez.' : 'This took longer than expected. Please try again.')
        : (this.fr ? 'Connexion interrompue. Réessayez.' : 'Lost the connection. Please try again.')),
    });
  }

  async requestAiFeedback() {
    if (this.aiFeedbackLoading) return;
    if (!this.auth.currentUser?.uid) {
      this.aiFeedbackError =
        'Please sign in to request an AI evaluation of your solution.';
      return;
    }

    const prompt = this.buildAiPrompt();
    if (!prompt) {
      this.aiFeedbackError =
        'We need more solution details before we can request AI feedback.';
      return;
    }

    const evaluator = this.selectedAiEvaluator;
    this.aiFeedbackError = '';
    this.feedbackDownloadStatus = '';
    this.aiFeedbackLoading = true;
    this.aiFeedbackStatus = this.fr ? 'Évaluation en cours…' : 'Reviewing your strategy…';

    const docId = this.afs.createId();
    const collectionPath = `users/${this.auth.currentUser.uid}/${this.selectedAiEvaluator.collectionKey}/${docId}`;
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(collectionPath);

    this.aiFeedbackDocSub?.unsubscribe();
    this.aiFeedbackDocSub = this.watchStudioRequest(docRef, 180000, () => {}, snapshot => {
      this.aiFeedbackLoading = false;
      this.aiFeedbackStatus = '';
      const text = typeof snapshot.response === 'string' ? snapshot.response.trim() : '';
      if (!text) {
        this.aiFeedbackError = this.fr ? 'Évaluation vide. Réessayez.' : 'The review was empty. Please try again.';
        return;
      }
      this.feedbackEvaluator = evaluator;
      this.aiFeedbackText = text;
      this.aiFeedbackParsed = this.parseAiFeedback(text);
      this.aiFeedbackFormatted = formatStudioReport(text).html;
      void this.saveFeedbackToFirestore();
    }, error => {
      this.aiFeedbackLoading = false;
      this.aiFeedbackStatus = '';
      this.aiFeedbackError = error;
    });

    try {
      await docRef.set({ prompt });
    } catch (error) {
      console.error('AI feedback request failed', error);
      this.aiFeedbackLoading = false;
      this.aiFeedbackStatus = '';
      this.aiFeedbackError =
        'Unable to reach the AI evaluator right now. Please retry.';
      this.aiFeedbackDocSub?.unsubscribe();
    }
  }

  addDirectionIdea(text: string, field: HTMLTextAreaElement) {
    const next = [this.visualDirection.trim(), text].filter(Boolean).join('\n');
    if (next.length > this.directionLimit || this.visualDirection.includes(text)) return;
    this.visualDirection = next;
    field.focus();
  }

  async generateInfographic() {
    if (this.infographicLoading) return;
    if (!this.auth.currentUser?.uid) {
      this.infographicError = 'Please sign in to generate an infographic.';
      return;
    }

    if (!this.currentDraftText) {
      this.infographicError = 'We need more solution details before generating an infographic.';
      return;
    }

    this.infographicError = '';
    this.infographicLoading = true;
    this.infographicStatus = this.fr ? 'Création de l’infographie…' : 'Creating your visual summary…';

    const prompt = this.buildInfographicSource();
    const direction = infographicDirection(this.visualDirection);

    const docId = this.afs.createId();
    const collectionPath = `users/${this.auth.currentUser.uid}/infographics/${docId}`;
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(collectionPath);

    this.infographicDocSub?.unsubscribe();
    this.infographicDocSub = this.watchStudioRequest(docRef, 140000, message => {
      if (message && !this.fr) this.infographicStatus = message;
    }, snapshot => {
      if (!/^https:\/\//i.test(snapshot.imageUrl)) {
        this.infographicLoading = false;
        this.infographicStatus = '';
        this.infographicError = this.fr ? 'Image indisponible. Réessayez.' : 'No image was returned. Please try again.';
        return;
      }
      void this.loadInfographic(snapshot.imageUrl);
    }, error => {
      this.infographicLoading = false;
      this.infographicStatus = '';
      this.infographicError = error;
    });

    try {
      await docRef.set({
        prompt,
        ...(direction ? { visualDirection: direction } : {}),
        solutionId: this.id,
        solutionTitle: this.currentSolution.title || 'Strategy'
      });
    } catch (error) {
      console.error('Infographic generation request failed', error);
      this.infographicLoading = false;
      this.infographicStatus = '';
      this.infographicError = 'Unable to start infographic generation. Please retry.';
      this.infographicDocSub?.unsubscribe();
    }
  }

  async generateAiPresentation() {
    if (this.presentationLoading) return;
    const uid = this.auth.currentUser?.uid;
    const solutionId = this.currentSolution?.solutionId || this.id;

    if (!uid) {
      this.presentationError = 'Please sign in to generate a presentation.';
      return;
    }

    if (!solutionId) {
      this.presentationError = 'No solution was found for this page.';
      return;
    }

    this.presentationLoading = true;
    this.presentationError = '';
    this.presentationStatus = this.fr ? 'Préparation du diaporama…' : 'Reading your solution and documents…';

    const docId = this.afs.createId();
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(
      `users/${uid}/presentation-requests/${docId}`
    );

    this.presentationRequestSub?.unsubscribe();
    this.presentationRequestSub = this.watchStudioRequest(docRef, 320000, message => {
      if (message && !this.fr) this.presentationStatus = message;
    }, snapshot => {
      this.presentationLoading = false;
      this.presentationStatus = '';
      const deck = snapshot.response;
      this.presentationReady = true;
      this.presentationTitle = deck?.title || this.currentSolution.title || '';
      this.presentationCount = deck?.slideCount || 0;
      this.presentationGoogleId = deck?.googleSlidesId || '';
      this.presentationGoogleSlidesUrl = deck?.googleSlidesEditUrl || deck?.googleSlidesUrl || '';
      this.presentationPresentUrl = deck?.googleSlidesPresentUrl || '';
      this.presentationPptxUrl = deck?.downloadUrl || deck?.pptxDownloadURL || '';
    }, error => {
      this.presentationLoading = false;
      this.presentationStatus = '';
      this.presentationError = error;
    });

    try {
      await docRef.set({
        solutionId,
        status: { state: 'QUEUED', message: 'Queued for generation.' },
        requestedAt: Date.now(),
        mode: 'google-slides-primary',
      });
    } catch (error) {
      console.error('Presentation generation request failed', error);
      this.presentationLoading = false;
      this.presentationStatus = '';
      this.presentationError =
        'Unable to start presentation generation. Please retry.';
      this.presentationRequestSub?.unsubscribe();
    }
  }

  private buildInfographicSource(): string {
    const overview = this.toPlainTextWithBreaks(this.currentSolution.description || '').slice(0, 600);
    return [overview, this.currentDraftText.slice(0, 4300)].filter(Boolean).join('\n\n');
  }

  // Keep one in-memory copy for both the preview and native download link.
  // It stays valid when the Studio panel closes and reopens, even when offline.
  async loadInfographic(url: string) {
    if (this.infographicFetch) return;
    this.infographicLoading = true;
    this.infographicStatus = this.fr ? 'Chargement de l’image…' : 'Loading your image…';
    this.infographicError = '';
    const request = this.infographicFetch = new AbortController();
    const timer = window.setTimeout(() => request.abort(), 25000);
    try {
      const response = await fetch(url, { signal: request.signal, referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('Image unavailable');
      const image = await response.blob();
      const format = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[image.type];
      if (!format || !image.size) throw new Error('Invalid image');
      if (this.infographicFetch !== request) return;
      const title = (this.currentSolution.title || 'strategy').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase();
      const href = URL.createObjectURL(image);
      if (this.infographicFile) URL.revokeObjectURL(this.infographicFile.href);
      this.infographicFile = { href, filename: title + '-infographic.' + format, format: format.toUpperCase() };
    } catch {
      if (this.infographicFetch !== request) return;
      if (this.infographicFile) URL.revokeObjectURL(this.infographicFile.href);
      this.infographicFile = undefined;
      this.infographicError = this.fr
        ? 'L’image est créée. Rechargez-la ou ouvrez l’original pour l’enregistrer.'
        : 'Your image was created. Retry loading it or open the original to save it.';
    } finally {
      clearTimeout(timer);
      if (this.infographicFetch === request) {
        this.infographicFetch = undefined;
        this.infographicLoading = false;
        this.infographicStatus = '';
        this.infographicZoom = false;
        this.editingInfographic = false;
        this.infographicUnavailable = false;
        this.infographicImageUrl = url;
      }
    }
  }

  private studioDate() {
    return new Date().toLocaleDateString(this.fr ? 'fr-FR' : 'en-US', { dateStyle: 'long' });
  }

  async downloadSolutionPdf() {
    if (this.downloadingFeedbackPdf || !this.aiFeedbackText) return;
    this.downloadingFeedbackPdf = true;
    this.feedbackDownloadStatus = '';
    try {
      const strategy = this.canExportDraft
        ? '<h2>' + (this.fr ? 'Synthèse stratégique' : 'Strategy review') + '</h2>' + this.exportHtml(this.exportDraftHtml) : '';
      const html = '<h2>' + (this.fr ? 'Évaluation IA' : 'AI review') + ' · ' +
        this.escapeHtml(this.feedbackEvaluator.name) + '</h2>' + this.aiFeedbackFormatted + strategy;
      const { createStudioPdf } = await import('./studio-pdf');
      const file = await createStudioPdf({
        title: this.currentSolution.title || 'Solution', label: this.fr ? 'Évaluation' : 'Feedback',
        byline: this.exportContributors(), date: this.studioDate(), html, fr: this.fr,
      });
      this.triggerDownload(file.blob, this.buildDraftFileName('pdf').replace(/\.pdf$/, '-feedback.pdf'));
      if (file.missingImages) this.feedbackDownloadStatus = this.fr ? 'Certaines images sont indisponibles.' : 'Some images could not be included.';
    } catch {
      this.feedbackDownloadStatus = this.fr ? 'Téléchargement impossible. Réessayez.' : 'Couldn’t prepare the PDF. Please try again.';
    } finally {
      this.downloadingFeedbackPdf = false;
    }
  }

  get isStrategyReviewBehindSteps(): boolean {
    if (this.currentSolution?.strategyReviewSyncStatus === 'attention') {
      return true;
    }

    const stepsUpdatedAt = this.solutionTimestampMillis(
      this.currentSolution?.stepsUpdatedAt
    );
    const reviewedAgainstStepsAt = this.solutionTimestampMillis(
      this.currentSolution?.strategyReviewReviewedAgainstStepsAt
    );
    const legacyDraftUpdatedAt = this.solutionTimestampMillis(
      this.currentSolution?.draftUpdatedAt
    );
    const comparisonTimestamp =
      reviewedAgainstStepsAt || legacyDraftUpdatedAt;

    return (
      stepsUpdatedAt > 0 &&
      comparisonTimestamp > 0 &&
      stepsUpdatedAt > comparisonTimestamp
    );
  }

  reviewStrategyChangesBeforeExport(): void {
    this.downloadDialog?.nativeElement.close();
    this.closeStudioTool();
    this.playgroundStepComponents?.first?.focusStrategySyncPanel();
  }

  private get exportDraftHtml(): string {
    const writer = this.playgroundStepComponents?.first;
    return (writer?.isStrategyReviewStep && writer.dataInitialized
      ? writer.strategyReview : this.currentSolution?.strategyReview) || '';
  }

  get canExportDraft(): boolean {
    return this.hasMeaningfulStepAnswer(this.exportDraftHtml);
  }

  get canExportWork(): boolean {
    return this.canExportDraft || this.hasMeaningfulStepAnswer(this.currentSolution?.description) ||
      this.stepProgress.slice(0, 4).some(step => step.answered > 0);
  }

  private exportContributors(): string {
    // A shared file should credit people without exposing invitation addresses.
    const names = [this.currentSolution.authorName, ...this.teamMembers.map(member =>
      [member.firstName, member.lastName].filter(Boolean).join(' '))];
    const unique = new Map<string, string>();
    for (const raw of names) {
      const name = this.normalizeWhitespace(raw);
      if (name && !name.includes('@')) unique.set(name.toLowerCase(), name);
    }
    return [...unique.values()].join(', ');
  }

  async downloadWork(scope: 'complete' | 'draft', format: 'pdf' | 'docx'): Promise<void> {
    if (this.downloadId) return;
    this.downloadId = scope + '-' + format;
    this.downloadError = false;
    this.downloadStatus = this.fr ? 'Préparation du fichier…' : 'Preparing your file…';
    try {
      const writer = this.playgroundStepComponents?.first;
      if (!writer?.isStrategyReviewStep || writer.strategyBusy || !(await writer.canLeave())) {
        this.downloadError = true;
        this.downloadStatus = this.fr ? 'Terminez l’enregistrement du brouillon avant de réessayer.'
          : 'Finish saving your Step 5 changes, then try again.';
        return;
      }
      const complete = scope === 'complete';
      if (complete ? !this.canExportWork : !this.canExportDraft) {
        this.downloadError = true;
        this.downloadStatus = this.fr ? 'Aucun contenu à télécharger.' : 'There’s no content to download yet.';
        return;
      }
      const title = this.currentSolution.title?.trim() || (this.fr ? 'Solution sans titre' : 'Untitled solution');
      const label = complete ? (this.fr ? 'Travail complet' : 'Complete work')
        : (this.fr ? 'Synthèse stratégique' : 'Strategy review');
      const date = this.studioDate();
      const byline = this.exportContributors();
      const filename = complete ? this.buildCompleteWorkFileName(format) : this.buildDraftFileName(format);
      const html = complete ? this.buildCompleteWorkHtml() : this.exportHtml(this.exportDraftHtml);
      let blob: Blob;
      let missingImages = 0;
      if (format === 'pdf') {
        const { createStudioPdf } = await import('./studio-pdf');
        const result = await createStudioPdf({ title, label, byline, date, html, fr: this.fr });
        blob = result.blob;
        missingImages = result.missingImages;
      } else {
        const [{ Packer }, content] = await Promise.all([this.loadDocx(), prepareStudioContent(html), studioLogo()]);
        missingImages = content.missingImages;
        const blocks = this.buildStudioWordBlocks(content);
        blob = await Packer.toBlob(await this.buildDraftDocument(title, blocks, label, byline, date));
      }
      this.triggerDownload(blob, filename);
      this.downloadStatus = missingImages
        ? (this.fr ? 'Téléchargement lancé. Certaines images sont indisponibles.' : 'Download started. Some images could not be included.')
        : (this.fr ? 'Téléchargement lancé.' : 'Download started.');
    } catch (error) {
      console.error('Studio download failed', error);
      this.downloadError = true;
      this.downloadStatus = this.fr ? 'Impossible de préparer le fichier. Réessayez.'
        : 'Couldn’t prepare this file. Please try again.';
    } finally {
      this.downloadId = '';
    }
  }

  private async buildDraftDocument(
    title: string, contentBlocks: DraftDocxBlock[], label: string, byline: string, date: string
  ): Promise<Document> {
    const logo = await studioLogo();
    const blocks = contentBlocks.length
      ? contentBlocks
      : [this.draftBodyParagraph('No draft content is available yet.', { italic: true, color: '6B7280' })];

    return new this.docx!.Document({
      numbering: {
        config: [
          {
            reference: 'draft-bullets',
            levels: [
              {
                level: 0,
                format: this.docx!.LevelFormat.BULLET,
                text: '\u2022',
                alignment: this.docx!.AlignmentType.LEFT,
                style: { paragraph: { indent: { left: 720, hanging: 360 } } },
              },
            ],
          },
          {
            reference: 'draft-numbers',
            levels: [
              {
                level: 0,
                format: this.docx!.LevelFormat.DECIMAL,
                text: '%1.',
                alignment: this.docx!.AlignmentType.LEFT,
                style: { paragraph: { indent: { left: 720, hanging: 360 } } },
              },
            ],
          },
        ],
      },
      styles: {
        default: {
          document: {
            run: { font: 'Arial', size: 22, color: '444441' },
            paragraph: { spacing: { after: 120, line: 300 } },
          },
        },
        paragraphStyles: [
          {
            id: 'Heading1',
            name: 'Heading 1',
            basedOn: 'Normal',
            next: 'Normal',
            quickFormat: true,
            run: { size: 32, bold: true, font: 'Arial', color: '1F6B4C' },
            paragraph: {
              spacing: { before: 360, after: 140 },
              outlineLevel: 0,
              border: { bottom: { style: this.docx!.BorderStyle.SINGLE, size: 6, color: 'CFE0D8', space: 4 } },
            },
          },
          {
            id: 'Heading2',
            name: 'Heading 2',
            basedOn: 'Normal',
            next: 'Normal',
            quickFormat: true,
            run: { size: 28, bold: true, font: 'Arial', color: '0F766E' },
            paragraph: { spacing: { before: 300, after: 120 }, outlineLevel: 1 },
          },
          {
            id: 'Heading3',
            name: 'Heading 3',
            basedOn: 'Normal',
            next: 'Normal',
            quickFormat: true,
            run: { size: 23, bold: true, font: 'Arial', color: '185FA5' },
            paragraph: { spacing: { before: 220, after: 80 }, outlineLevel: 2 },
          },
        ],
      },
      sections: [
        {
          properties: {
            page: {
              size: { width: 12240, height: 15840 },
              margin: { top: 1080, right: 1440, bottom: 1080, left: 1440 },
            },
          },
          footers: { default: this.buildDraftFooter() },
          children: [
            new this.docx!.Paragraph({
              keepNext: true, spacing: { after: 180 },
              children: [
                ...(logo ? [new this.docx!.ImageRun({
                  data: logo.data, type: 'jpg', transformation: {width: 23, height: 23},
                })] : []),
                new this.docx!.TextRun({text: '  Global Solutions Lab     /     ' + label, size: 19, color: '12675D'}),
              ],
            }),
            new this.docx!.Paragraph({
              keepNext: true, spacing: { after: 90 },
              children: [new this.docx!.TextRun({text: title, font: 'Georgia', size: 54, color: '172F2B'})],
            }),
            new this.docx!.Paragraph({
              keepNext: true, spacing: { after: 200 },
              children: [new this.docx!.TextRun({text: [byline, date].filter(Boolean).join('    ·    '), size: 20, color: '536661'})],
            }),
            ...blocks,
          ],
        },
      ],
    });
  }

  private buildDraftFooter(): Footer {
    return new this.docx!.Footer({
      children: [
        new this.docx!.Paragraph({
          border: {
            top: { style: this.docx!.BorderStyle.SINGLE, size: 2, color: 'D8DEE4' },
          },
          spacing: { before: 120 },
          children: [
            new this.docx!.ExternalHyperlink({
              link: 'https://globalsolutionlab.com/',
              children: [
                new this.docx!.TextRun({
                  text: 'Global Solutions Lab',
                  size: 16,
                  color: '0F766E',
                  font: 'Arial',
                }),
              ],
            }),
            new this.docx!.TextRun({ text: '  |  Page ', size: 16, color: '6B7280', font: 'Arial' }),
            new this.docx!.TextRun({ children: [this.docx!.PageNumber.CURRENT], size: 16, color: '6B7280', font: 'Arial' }),
          ],
        }),
      ],
    });
  }

  private draftBodyParagraph(
    text: string,
    opts: { bold?: boolean; italic?: boolean; color?: string; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}
  ): Paragraph {
    return new this.docx!.Paragraph({
      alignment: opts.alignment,
      spacing: { before: 40, after: 130, line: 300 },
      children: this.buildDocxLinkedRuns(text, {
        font: 'Arial',
        size: 22,
        color: opts.color || '444441',
        bold: !!opts.bold,
        italics: !!opts.italic,
      }),
    });
  }

  private wordCellRuns(element: Element, size: number, bold = false): (TextRun | ExternalHyperlink)[] {
    const word = this.docx!;
    const runs: (TextRun | ExternalHyperlink)[] = [];
    const visit = (node: Node, href = '', strong = false) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent) {
        const text = node.textContent;
        const run = new word.TextRun({ text, size, bold: bold || strong, font: 'Arial',
          color: href || bold ? '11695D' : '253430', underline: href ? {} : undefined });
        runs.push(href ? new word.ExternalHyperlink({ link: href, children: [run] }) : run);
      } else if (node instanceof Element && !node.matches('script,style,template,noscript')) {
        if (node.matches('br')) runs.push(new word.TextRun({break: 1}));
        const link = node.getAttribute('href') || '';
        node.childNodes.forEach(n => visit(n, /^https?:\/\//i.test(link) ? link : href, strong || node.matches('b,strong')));
      }
    };
    visit(element);
    return runs;
  }

  private draftCaption(text: string): Paragraph {
    return new this.docx!.Paragraph({
      alignment: this.docx!.AlignmentType.CENTER,
      spacing: { before: 60, after: 140 },
      children: [new this.docx!.TextRun({ text, font: 'Arial', size: 18, italics: true, color: '64748B' })],
    });
  }

  private draftSpacer(before = 120): Paragraph {
    return new this.docx!.Paragraph({ spacing: { before, after: 0 }, children: [new this.docx!.TextRun({ text: '' })] });
  }

  private draftBorders(color = 'E2E8F0') {
    const border = { style: this.docx!.BorderStyle.SINGLE, size: 1, color };
    return { top: border, bottom: border, left: border, right: border };
  }

  private equalColumnWidths(totalWidth: number, count: number): number[] {
    const safeCount = Math.max(1, count);
    const base = Math.floor(totalWidth / safeCount);
    const widths = new Array(safeCount).fill(base);
    widths[widths.length - 1] += totalWidth - widths.reduce((sum, width) => sum + width, 0);
    return widths;
  }

  private getDraftAuthorName(): string {
    const profileName = this.normalizeWhitespace(
      `${this.auth.currentUser?.firstName || ''} ${this.auth.currentUser?.lastName || ''}`
    );
    return this.normalizeWhitespace(
      this.currentSolution?.authorName || profileName || this.auth.currentUser?.email || ''
    );
  }

  private getDraftTeamNameList(): string[] {
    return this.teamMembers
      .map((member) => this.normalizeWhitespace(`${member.firstName || ''} ${member.lastName || ''}`) || member.email || '')
      .filter(Boolean)
      .filter((name, index, names) =>
        names.findIndex((candidate) => candidate.toLowerCase() === name.toLowerCase()) === index
      );
  }

  private getReportPeopleMetadata(): { label: 'Author' | 'Team'; value: string } {
    const teamNames = this.getDraftTeamNameList();
    const names = teamNames.length ? teamNames : [this.getDraftAuthorName()].filter(Boolean);

    if (names.length <= 1) {
      return { label: 'Author', value: names[0] || 'Unknown' };
    }

    return { label: 'Team', value: names.join(', ') };
  }

  readonly reportCollections = [
    { en: 'Strategy', fr: 'Stratégie', groups: ['summary', 'policy'] },
    { en: 'Funding', fr: 'Financement', groups: ['funder'] },
    { en: 'Outreach', fr: 'Communication', groups: ['article', 'social', 'teacher', 'conference', 'youtube'] },
  ].map(item => ({ ...item, formats: this.reportTypes.filter(type => item.groups.includes(type.group))
      .sort((a, b) => Number(b.id === 'executive-summary') - Number(a.id === 'executive-summary')) }));

  selectReportType(report: ReportType) {
    this.reportOptions.set(this.selectedReportTypeId, { instruction: this.reportInstruction, focus: this.reportFocus });
    const saved = this.reportOptions.get(report.id);
    this.selectedReportTypeId = report.id;
    this.reportInstruction = saved?.instruction ?? report.instruction;
    this.reportFocus = saved?.focus ?? '';
    this.reportError = '';
    this.toolBody?.nativeElement.scrollTo(0, 0);
  }

  private reportDirections() {
    const base = this.reportInstruction.trim() || this.getSelectedReportType()?.instruction || '';
    return [base, this.reportFocus.trim()].filter(Boolean).join('\n\n');
  }

  jumpToReportSection(select: HTMLSelectElement) {
    const body = this.toolBody?.nativeElement;
    if (!body || !select.value) return;
    if (select.value === 'top') body.scrollTop = 0;
    else body.querySelectorAll('article h2')[Number(select.value)]?.scrollIntoView({block: 'start'});
    select.value = '';
  }

  private primaryReportIds = [
    'executive-summary',
    'business-model-canvas',
    'policy-brief',
    'business-plan',
    'funder-brief',
    'funding-sources',
    'op-ed',
    'press-release',
  ];

  getPrimaryReports(): ReportType[] {
    return this.reportTypes.filter((r) =>
      this.primaryReportIds.includes(r.id)
    );
  }

  getSuggestedReports(): ReportType[] {
    return this.reportTypes.filter(
      (r) => !this.primaryReportIds.includes(r.id)
    );
  }

  getSelectedReportType(): ReportType | undefined {
    return this.reportTypes.find((type) => type.id === this.selectedReportTypeId);
  }

  getReportTypeForExport(): ReportType | undefined {
    return this.reportTypes.find((type) => type.id === (this.reportResultTypeId || this.selectedReportTypeId));
  }

  private buildPolicyBriefRequest() {
    if (this.policyBriefScope === 'selected-component' && !this.policyBriefFocus.trim()) {
      throw new Error('Enter the component you want this brief to focus on, or choose Whole strategy.');
    }
    const questionMap = this.buildQuestionPromptMap();
    return {
      source: this.currentSolution ? buildPolicyBriefSource({
        title: this.currentSolution.title || '',
        draft: this.currentDraftText || this.toPlainTextWithBreaks(this.currentSolution.strategyReview),
        description: this.toPlainTextWithBreaks(this.currentSolution.description),
        supportingSteps: '',
        stepAnswers: Object.entries(this.currentSolution.status || {})
          .filter(([id]) => /^S[1-4]-[A-Z]$/.test(id))
          .map(([id, answer]) => ({ id, question: questionMap[id] || id, answer: this.toPlainTextWithBreaks(answer) }))
          .filter((entry) => entry.answer.trim()),
      }) : '',
      authors: this.getReportPeopleMetadata().value,
      context: { ...this.policyBriefContext },
      scope: { mode: this.policyBriefScope, focus: this.policyBriefScope === 'selected-component' ? this.policyBriefFocus.trim() : '' },
      instruction: this.reportDirections() || POLICY_BRIEF_REPORT.instruction,
    };
  }

  async generateReport() {
    if (this.reportLoading || this.downloadingReportDocx || this.downloadingReportPdf) return;
    if (!this.auth.currentUser?.uid) {
      this.reportError = 'Please sign in to generate a report.';
      return;
    }

    const reportType = this.getSelectedReportType();
    const isPolicyBrief = reportType?.id === 'policy-brief';
    let policyBriefRequest: ReturnType<PlaygroundStepsComponent['buildPolicyBriefRequest']> | undefined;
    let prompt: string;
    try {
      policyBriefRequest = isPolicyBrief ? this.buildPolicyBriefRequest() : undefined;
      prompt = isPolicyBrief ? (policyBriefRequest?.source ? 'Report Type: Policy Brief' : '') : this.buildReportPrompt();
    } catch (error) {
      this.reportError = error instanceof Error ? error.message : 'Please check the policy brief source and scope.';
      return;
    }
    if (!prompt) {
      this.reportError = 'We need more solution details before we can generate a report.';
      return;
    }

    this.reportError = '';
    this.reportDownloadStatus = '';
    this.reportLoading = true;
    this.reportStatus = this.fr ? 'Rédaction du rapport…' : 'Writing your report…';
    const title = this.currentSolution?.title?.trim() || (this.fr ? 'Solution sans titre' : 'Untitled solution');
    const byline = this.exportContributors();
    const type = reportType?.id || 'custom';
    const docRef = this.afs.doc<any>('users/' + this.auth.currentUser.uid + '/report-requests/' + this.afs.createId());
    this.reportDocSub?.unsubscribe();
    const fail = (error: string) => {
      this.reportLoading = false;
      this.reportStatus = '';
      this.reportError = error;
      this.editingReport = true;
    };
    this.reportDocSub = this.watchStudioRequest(docRef, 550000, message => {
      if (message) this.reportStatus = message;
    }, snapshot => {
      let policy: PolicyBrief | null = null;
      try {
        if (isPolicyBrief) policy = parsePolicyBrief(snapshot.policyBrief);
      } catch {
        fail('The policy brief is incomplete or has invalid citations. Please generate it again.');
        return;
      }
      const text = policy ? policyBriefToText(policy) :
        typeof snapshot.response === 'string' ? snapshot.response.trim() : '';
      // Policy title, date and author already appear in the masthead.
      const start = policy ? text.indexOf('\n\nFor: ') : -1;
      const body = start < 0 ? text : text.slice(start + 2);
      const result = formatStudioReport(body, type);
      if (!result.html) {
        fail(this.fr ? 'Le rapport est vide. Réessayez.' : 'No report was returned. Please try again.');
        return;
      }
      // Replace a previous document only after the entire new one is usable.
      this.policyBrief = policy;
      this.reportText = text;
      this.reportHeading = policy?.title || title;
      this.reportByline = policy?.authors || byline;
      this.reportDate = policy?.generatedOn || this.studioDate();
      this.reportResultTypeId = type;
      this.reportFormatted = result.html;
      this.reportSections = result.sections;
      this.reportStatus = '';
      this.reportLoading = false;
      this.editingReport = false;
    }, fail);
    try {
      await docRef.set({ prompt, reportTypeId: type, ...(policyBriefRequest ? { policyBriefRequest } : {}) });
    } catch {
      this.reportDocSub?.unsubscribe();
      fail(this.fr ? 'Connexion impossible. Réessayez.' : 'Couldn’t start the report. Please try again.');
    }
  }

  private buildReportPdfInput() {
    const type = this.getReportTypeForExport();
    return {
      reportTypeId: type?.id || 'report', label: type?.title || 'Report', title: this.reportHeading,
      byline: this.reportByline, date: this.reportDate, html: this.reportFormatted, fr: this.fr,
      concise: type?.id === 'executive-summary',
    };
  }

  async downloadReport(format: 'pdf' | 'docx') {
    if (!this.reportFormatted || this.downloadingReportPdf || this.downloadingReportDocx) return;
    this.downloadingReportPdf = format === 'pdf';
    this.downloadingReportDocx = format === 'docx';
    this.reportDownloadStatus = this.fr ? 'Préparation du fichier…' : 'Preparing your file…';
    const input = this.buildReportPdfInput();
    const filename = this.buildReportFileName(format);
    try {
      const policy = this.policyBrief;
      let blob: Blob;
      if (format === 'pdf') {
        if (policy) {
          const { buildPolicyBriefPdf } = await import('src/app/utils/policy-brief-export');
          blob = buildPolicyBriefPdf(policy);
        } else {
          const { createStudioPdf } = await import('./studio-pdf');
          blob = (await createStudioPdf(input)).blob;
        }
      } else if (policy) {
        const [{ Packer }, { buildPolicyBriefDocx }] = await Promise.all([
          this.loadDocx(), import('src/app/utils/policy-brief-export'),
        ]);
        blob = await Packer.toBlob(buildPolicyBriefDocx(policy));
      } else {
        const [{ Packer }, content] = await Promise.all([
          this.loadDocx(), prepareStudioContent(input.html), studioLogo(),
        ]);
        const doc = await this.buildDraftDocument(input.title, this.buildStudioWordBlocks(content),
          input.label, input.byline, input.date);
        blob = await Packer.toBlob(doc);
      }
      this.triggerDownload(blob, filename);
      this.reportDownloadStatus = '';
    } catch {
      this.reportDownloadStatus = this.fr ? 'Impossible de préparer le fichier. Réessayez.' : 'Couldn’t prepare this file. Please try again.';
    } finally {
      this.downloadingReportPdf = false;
      this.downloadingReportDocx = false;
    }
  }

  ngOnDestroy(): void {
    this.evaluatorSearchSub?.unsubscribe();
    this.teamRosterRequestId++;
    this.workspaceSub?.unsubscribe();
    this.writing.complete();
    this.teamPresenceDragCleanup?.();
    this.teamPresenceDragCleanup = undefined;
    this.langSub?.unsubscribe();
    this.aiFeedbackDocSub?.unsubscribe();
    this.reportDocSub?.unsubscribe();
    this.infographicDocSub?.unsubscribe();
    this.infographicFetch?.abort();
    this.infographicFetch = undefined;
    if (this.infographicFile) URL.revokeObjectURL(this.infographicFile.href);
    this.presentationRequestSub?.unsubscribe();
    this.deckMetadataSub?.unsubscribe();
    this.insertRequestSub?.unsubscribe();
    this.solutionSub?.unsubscribe();
    this.questionTemplateSub?.unsubscribe();
    this.teamPresenceSub?.unsubscribe();
    this.teamTypingSub?.unsubscribe();
    this.discussionUnreadSub?.unsubscribe();
    this.dismissDiscussionToast();
    // Clear chat context when leaving the playground
    this.chatContext.clearContext();
  }

  private initializeLanguageSupport() {
    this.setLocalizedContent(this.languageService.currentLanguage);
    this.langSub = this.languageService.languageChanges$.subscribe((event) => {
      this.setLocalizedContent(event.lang);
    });
  }

  private setLocalizedContent(language: string) {
    const lang = this.isSupportedLanguage(language)
      ? language
      : this.defaultLanguage;
    this.currentLanguage = lang;
    const content = this.localizedContent[lang];
    this.steps = [...content.steps];
    this.subtitles = [...content.subtitles];
    this.AllQuestions = this.activeQuestionTemplate?.mode === 'custom'
      ? questionRecordToGroups(this.activeQuestionTemplate.locales[lang])
      : getDefaultQuestions(lang);
    this.buttontexts = this.createButtonTexts(lang);
    this.updateTeamPresenceSummary();
  }

  private watchQuestionTemplate(): void {
    this.questionTemplateSub?.unsubscribe();
    this.questionTemplateSub = this.questionTemplates
      .watchForSolution(String(this.id || ''), this.currentSolution)
      .subscribe((template) => {
        this.activeQuestionTemplate = template;
        this.setLocalizedContent(this.currentLanguage);
        this.refreshStepProgress();
        this.updateChatContextStep();
      });
  }

  private createButtonTexts(language: SupportedLanguage): string[] {
    const labels = this.buttonLabels[language];
    const values = new Array(this.steps.length).fill(labels.next);
    if (values.length) {
      values[values.length - 1] = labels.preview;
    }
    return values;
  }

  private isSupportedLanguage(language: string): language is SupportedLanguage {
    return Object.prototype.hasOwnProperty.call(this.localizedContent, language);
  }

  get hasStructuredFeedback(): boolean {
    return (
      this.aiFeedbackParsed.scores.length > 0 ||
      this.aiFeedbackParsed.improvements.length > 0 ||
      !!this.aiFeedbackParsed.readinessLevel
    );
  }

  private parseAiFeedback(raw: string): AiFeedbackDisplay {
    const result: AiFeedbackDisplay = { scores: [], improvements: [] };
    if (!raw) {
      return result;
    }

    const lines = raw
      .split(/\r?\n/)
      .map(line => this.stripMarkdown(line.trim().replace(/^#{1,6}\s+/, '')))
      .filter((line) => line.length);

    let section: 'scores' | 'improvements' | 'readiness' | null = null;

    for (const line of lines) {
      const normalized = line.replace(/[:：]\s*$/, '').toLowerCase();

      // Support both English and French section headers
      if (normalized === 'scores') {
        section = 'scores';
        continue;
      }
      if (normalized === 'improvements' || normalized === 'améliorations') {
        section = 'improvements';
        continue;
      }
      // Check for readiness level in English or French
      const lowerLine = line.toLowerCase();
      if (lowerLine.startsWith('readiness level') || lowerLine.startsWith('niveau de préparation')) {
        section = 'readiness';
        const details = line.includes(':') ? line.slice(line.indexOf(':') + 1) : '';
        if (details.trim()) {
          const cleaned = this.stripMarkdown(details.trim());
          const [label, ...rest] = cleaned.split(/\s+[-–—]\s+/);
          result.readinessLevel = label?.trim();
          result.readinessDetails = rest.join('-').trim();
        }
        continue;
      }

      if (section === 'scores') {
        const parsedScore = this.parseScoreLine(line);
        if (parsedScore) {
          result.scores.push(parsedScore);
        }
      } else if (section === 'improvements') {
        const improvement = this.stripMarkdown(
          line.replace(/^\d+\.\s*/, '').replace(/^[-•]\s*/, '')
        );
        if (improvement) {
          result.improvements.push(improvement);
        }
      } else if (section === 'readiness') {
        if (!result.readinessLevel) {
          result.readinessLevel = this.stripMarkdown(line);
        } else {
          result.readinessDetails = [result.readinessDetails, this.stripMarkdown(line)].filter(Boolean).join(' ');
        }
      }
    }

    return result;
  }

  private parseScoreLine(line: string): AiScoreCard | null {
    const match = line.match(/^(?:[-•]\s*)?([^:]+):\s*(\d{1,2})\s*\/\s*10\s*(.*)$/i);
    if (!match) {
      return { label: this.stripMarkdown(line), raw: line };
    }

    const [, label, score, reasonRaw] = match;
    const reason = this.cleanReasonText(reasonRaw);

    return {
      label: this.stripMarkdown(label),
      scoreValue: score,
      scoreMax: '10',
      reason,
      raw: line,
    };
  }

  private cleanReasonText(text: string): string {
    const trimmed = text.trim();
    const noParens = trimmed.replace(/^\((.*)\)$/, '$1');
    return this.stripMarkdown(noParens);
  }

  private stripMarkdown(value: string): string {
    if (!value) {
      return '';
    }
    return value
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/_{2}(.*?)_{2}/g, '$1')
      .replace(/`(.*?)`/g, '$1')
      .trim();
  }

  private splitTextByUrls(value: string): Array<{ text: string; url?: string }> {
    const parts: Array<{ text: string; url?: string }> = [];
    const urlRegex = /https?:\/\/[^\s<>"')\]]+/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = urlRegex.exec(value)) !== null) {
      const rawUrl = match[0];
      const cleanUrl = rawUrl.replace(/[.,;:]+$/g, '');
      const trailing = rawUrl.slice(cleanUrl.length);
      if (match.index > lastIndex) {
        parts.push({ text: value.slice(lastIndex, match.index) });
      }
      parts.push({ text: cleanUrl, url: cleanUrl });
      if (trailing) {
        parts.push({ text: trailing });
      }
      lastIndex = match.index + rawUrl.length;
    }

    if (lastIndex < value.length) {
      parts.push({ text: value.slice(lastIndex) });
    }

    return parts.length ? parts : [{ text: value }];
  }

  private buildDocxLinkedRuns(
    text: string,
    opts: { font?: string; size?: number; color?: string; bold?: boolean; italics?: boolean } = {}
  ): Array<TextRun | ExternalHyperlink> {
    const font = opts.font || 'Arial';
    const size = opts.size || 22;
    const color = opts.color || '444441';

    return this.splitTextByUrls(text).map((part) => {
      if (!part.url) {
        return new this.docx!.TextRun({
          text: part.text,
          font,
          size,
          color,
          bold: !!opts.bold,
          italics: !!opts.italics,
        });
      }

      return new this.docx!.ExternalHyperlink({
        link: part.url,
        children: [
          new this.docx!.TextRun({
            text: part.text,
            font,
            size,
            color: '0F766E',
            underline: {},
          }),
        ],
      });
    });
  }

  private escapeHtml(value: string): string {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return value.replace(/[&<>"']/g, (m) => map[m]);
  }

  private buildAiPrompt(): string {
    const useFrench = this.currentLanguage === 'fr';
    
    const instructionsEn = `Role: You are the Evaluator for Global Solutions Lab.
Your job is to evaluate the user's solution using the official criteria and provide numerical scores + improvement feedback that align with the solution content.

Do the following every time:

1. Score the Solution (1–10 each)

Give a score for each category:

Achieve Preferred State

Technologically feasible (uses current tech)

Ecologically positive (regenerative)

Economical (funding identified)

Equitable/Socially just

Understandable (strategy clearly presented)

(1 = not viable, 5 = needs major improvement, 10 = ready to implement)

2. Explain Each Score

In 1–2 short sentences, explain why you gave that score.
Base every score on the solution text provided. Do not invent facts. If evidence is missing, say so and score accordingly.

3. Provide Improvements

Give 3–5 concrete, actionable recommendations that would strengthen the solution.

4. Readiness Level

Based on overall scoring, label the solution:

Initial Conceptualization (1–3)

Preliminary Design (4–6)

Advanced Development (7–8)

Ready to Implement (9–10)

Tone

Clear, constructive, encouraging; no harsh language, no fluff.

Output Format (strict)
Scores:
Achieve Preferred State: X/10 (reason)
Technologically feasible (uses current tech): X/10 (reason)
Ecologically positive (regenerative): X/10 (reason)
Economical (funding identified): X/10 (reason)
Equitable/Socially just: X/10 (reason)
Understandable (strategy clearly presented): X/10 (reason)

Improvements:
1.
2.
3.
4. (optional)
5. (optional)

Readiness Level: ______`;

    const instructionsFr = `Rôle : Vous êtes l'Évaluateur du Global Solutions Lab.
Votre mission est d'évaluer la solution de l'utilisateur selon les critères officiels et de fournir des scores numériques + un retour d'amélioration alignés avec le contenu de la solution.

IMPORTANT : Répondez ENTIÈREMENT en français.

Faites ce qui suit à chaque fois :

1. Notez la Solution (1–10 pour chaque catégorie)

Donnez une note pour chaque catégorie :

Atteindre l'état souhaité

Faisabilité technologique (technologies actuelles)

Écologiquement positif (régénératif)

Économique (financement identifié)

Équitable / justice sociale

Compréhensible (stratégie clairement présentée)

(1 = non viable, 5 = nécessite une amélioration majeure, 10 = prêt à mettre en œuvre)

2. Expliquez chaque note

En 1–2 phrases courtes, expliquez pourquoi vous avez donné cette note.
Basez chaque note strictement sur le texte fourni. N'inventez pas de faits. S'il manque des preuves, dites-le et notez en conséquence.

3. Proposez des améliorations

Donnez 3–5 recommandations concrètes et réalisables pour renforcer la solution.

4. Niveau de préparation

Selon la notation globale, qualifiez la solution :

Conceptualisation initiale (1–3)

Conception préliminaire (4–6)

Développement avancé (7–8)

Prêt à mettre en œuvre (9–10)

Ton

Clair, constructif, encourageant ; sans langage dur, sans superflu.

Format de sortie (strict)
Scores:
Atteindre l'état souhaité: X/10 (raison)
Faisabilité technologique (technologies actuelles): X/10 (raison)
Écologiquement positif (régénératif): X/10 (raison)
Économique (financement identifié): X/10 (raison)
Équitable / justice sociale: X/10 (raison)
Compréhensible (stratégie clairement présentée): X/10 (raison)

Améliorations:
1.
2.
3.
4. (optionnel)
5. (optionnel)

Niveau de préparation: ______`;

    const instructions = useFrench ? instructionsFr : instructionsEn;
    const solutionSummary = this.buildSolutionSummaryForAi();
    return solutionSummary ? `${instructions}\n\n${solutionSummary}` : '';
  }

  private buildReportPrompt(): string {
    const reportType = this.getSelectedReportType();
    if (reportType?.id === 'policy-brief') {
      return this.buildPolicyBriefRequest().source ? 'Report Type: Policy Brief' : '';
    }
    const instruction = this.reportDirections();
    const reportSource = this.buildReportSourceForAi();

    if (!reportSource || !instruction) {
      return '';
    }

    // Use custom system prompt if available for this report type, otherwise use default
    const hasCustomSystemPrompt = reportType?.systemPrompt?.trim();

    let intro: string;
    if (reportType?.id === 'funding-sources') {
      intro = `Role: You are a senior funding research analyst.
Use web research to identify real, current funding opportunities that match this exact solution.

Search method:
- Infer 4 to 8 search themes from the solution draft, focus area, beneficiary group, implementation profile, and SDGs.
- Use a geographic ladder: exact city/local area -> metro/nearby counties -> state/region -> national programs with explicit thematic fit.
- Search across a funding lane matrix before deciding the final list: community foundations, local/regional grantmakers, city/state/federal programs, education or civic innovation funds, accelerators, challenge prizes, corporate social impact programs, and mission-aligned foundations.
- Do not stop after the first 1 or 2 easy results. Build a candidate pool, remove duplicates, then return the strongest 8 to 10 funders.

Quality rules:
- Prefer direct official program, grant, application, request for proposals, funder initiative, or eligibility pages over generic homepages.
- Exclude search result pages, social feeds, generic fundraising advice pages, broad directories, and opportunities that are clearly closed.
- If a current deadline is visible, include it. If the page has no visible current cycle, write "Check current cycle" rather than inventing a date.
- Each funder must have a concrete fit rationale tied to the actual solution, not a generic "supports innovation" explanation.
- Include eligibility, suggested ask/angle, contact route when visible, and a specific next action.
- Every funder entry must include a full https:// URL that a user can open directly.
- If an application page is different from the program page, include both the program URL and the application URL.
- The Master Table must include a Link column containing the full URL, not only the funder name.

Output rules:
- Output plain text only: no markdown tables, no asterisks, no decorative separators.
- Do not output a "Quick Summary" heading.
- Use these sections in order: Cover Page, Funding Landscape Overview, Recommended Priority Targets, Funder Directory, Master Table, Contact Directory, Annex.
- Funding Landscape Overview and Recommended Priority Targets must be structured data only, not narrative paragraphs.`;
    } else if (hasCustomSystemPrompt) {
      // Use the specialized system prompt for reports like Business Model Canvas
      intro = reportType!.systemPrompt!;
    } else {
      intro = `Role: You are an elite report writer and strategic communications expert. Your documents are read by executives, funders, policymakers, and journalists at the highest levels.

WRITING STANDARDS:
- Craft compelling, specific section titles that tell a story — never use generic headings like "Introduction", "Background", or "Conclusion"
- Open with a powerful first sentence that captures the core insight or most striking finding
- Every paragraph earns its place — ruthlessly cut filler, cliches, and passive constructions
- Ground assertions in specific data points, figures, and evidence from the source material
- Write with authority and precision, as if for The Economist, McKinsey Quarterly, or a UN policy briefing
- Reference Global Solutions Lab naturally in the opening for context

STRUCTURAL RULES:
- Begin with a one-line executive hook — the single most important takeaway
- Organize content into clearly titled sections with descriptive, engaging headings
- Each section opens with a strong topic sentence supported by evidence
- Use bullet points only for lists of 3+ parallel items — prefer flowing prose
- Close with a forward-looking section on actionable next steps or recommendations

FORMATTING RULES:
- Output plain text only — no markdown, no asterisks, no special formatting characters
- Section headings end with a colon on their own line
- Keep paragraphs to 3-5 sentences for readability
- Use em-dashes, semicolons, and colons for sophisticated sentence structure

INTEGRITY RULES:
- Never fabricate facts, statistics, or quotes not in the source
- If key information is absent, note "Not detailed in the current draft" and move on
- Never contradict the source material
- Never include scores, rubrics, or evaluation language`;
    }

    const reportTitle = reportType?.title ? `Report Type: ${reportType.title}` : 'Report Type: Custom';
    return `${intro}\n\n${reportTitle}\nInstruction: ${instruction}\n\nSOURCE (Current Draft):\n${reportSource}`;
  }

  private buildReportSourceForAi(): string {
    if (!this.currentSolution) {
      return '';
    }

    // Prefer the user-edited current draft as the single source of truth.
    const draftText = (this.currentDraftText || '').trim();
    if (draftText) {
      return this.clampText(draftText, 12000);
    }

    // Fallback to compiled summary if no draft is available.
    return this.buildSolutionSummaryForAi();
  }

  private buildSolutionSummaryForAi(): string {
    if (!this.currentSolution) {
      return '';
    }

    const lines: string[] = [];
    const title = this.currentSolution.title || 'Untitled Solution';
    const author = this.currentSolution.authorName || 'Unknown team';
    const sdgs = this.currentSolution.sdgs?.length
      ? this.currentSolution.sdgs.join(', ')
      : '';
    const description = this.clampText(
      this.toPlainText(this.currentSolution.description),
      850
    );
    const strategyReview = this.clampText(
      this.toPlainText(this.currentSolution.strategyReview),
      1000
    );
    const statusSummary = this.clampText(this.extractStatusResponses(), 1600);

    lines.push(`Solution Title: ${title}`);
    lines.push(`Team: ${author}`);
    if (sdgs) {
      lines.push(`Focus SDGs: ${sdgs}`);
    }
    if (description) {
      lines.push(`Summary: ${description}`);
    }
    if (strategyReview) {
      lines.push(`Strategy Review Highlights: ${strategyReview}`);
    }
    if (statusSummary) {
      lines.push('Detailed Step Notes:');
      lines.push(statusSummary);
    }

    return lines.join('\n');
  }

  private extractStatusResponses(): string {
    if (!this.currentSolution?.status) {
      return '';
    }

    const grouped: Record<string, string[]> = {};
    const questionMap = this.buildQuestionPromptMap();

    Object.entries(this.currentSolution.status).forEach(([key, value]) => {
      const plainAnswer = this.toPlainText(value);
      if (!plainAnswer) {
        return;
      }

      const prefix = key.split('-')[0];
      const question = this.normalizeWhitespace(questionMap[key] || key);
      const formatted = `${question}: ${plainAnswer}`;

      if (!grouped[prefix]) {
        grouped[prefix] = [];
      }
      grouped[prefix].push(formatted);
    });

    const labels: Record<string, string> = {
      S1: 'Step 1 – Problem State',
      S2: 'Step 2 – Preferred State',
      S3: 'Step 3 – Plan / Solution',
      S4: 'Step 4 – Implementation',
      S5: 'Step 5 – Strategy Review',
    };

    const orderedPrefixes = ['S1', 'S2', 'S3', 'S4', 'S5'];
    const sections: string[] = [];

    orderedPrefixes.forEach((prefix) => {
      if (!grouped[prefix]?.length) {
        return;
      }
      sections.push(`${labels[prefix] ?? prefix}:`);
      grouped[prefix].forEach((entry) => sections.push(`- ${entry}`));
    });

    return sections.join('\n');
  }

  private buildQuestionPromptMap(): Record<string, string> {
    const map: Record<string, string> = {};

    this.questionsTitles.forEach((titles, stepIndex) => {
      titles.forEach((key, questionIndex) => {
        const prompt = this.AllQuestions[stepIndex]?.[questionIndex];
        if (prompt) {
          map[key] = prompt;
        }
      });
    });

    return map;
  }

  private normalizeWhitespace(value?: string): string {
    return (value || '').replace(/\s+/g, ' ').trim();
  }

  private toPlainText(value?: string): string {
    if (!value) {
      return '';
    }

    if (typeof document !== 'undefined') {
      const temp = document.createElement('div');
      temp.innerHTML = value;
      return this.normalizeWhitespace(temp.textContent || temp.innerText || '');
    }

    return this.normalizeWhitespace(value.replace(/<[^>]+>/g, ' '));
  }

  private toPlainTextWithBreaks(value?: string): string {
    if (!value) {
      return '';
    }

    let html = value;
    html = html.replace(/<br\s*\/?>/gi, '\n');
    html = html.replace(/<\/p>|<\/div>|<\/h[1-6]>/gi, '\n');
    html = html.replace(/<li[^>]*>/gi, '- ');
    html = html.replace(/<\/li>/gi, '\n');
    html = html.replace(/<[^>]+>/g, ' ');
    html = html.replace(/\r\n/g, '\n');
    html = html.replace(/\n{3,}/g, '\n\n');
    return html.trim();
  }

  private buildCurrentDraftText(): string {
    const draftHtml = this.currentSolution?.strategyReview || '';
    const draftText = this.toPlainTextWithBreaks(draftHtml);
    if (draftText) {
      return draftText;
    }
    return this.extractStatusResponses();
  }

  private updateCurrentDraftText(): void {
    this.currentDraftText = this.buildCurrentDraftText();
  }

  private exportHtml(value: string): string {
    return /<[a-z][^>]*>/i.test(value) ? value : this.textToHtml(value);
  }

  private exportPrompt(key: string, prompt: string): string {
    if (this.activeQuestionTemplate?.mode === 'custom') return prompt;
    // The standard editor prompts include coaching instructions and fragments
    // completed by controls in the editor. Print the question the team answered.
    if (key === 'S4-G') return this.fr
      ? 'Quels effets la solution aurait-elle sur l’économie, l’emploi, l’environnement et la santé dans la communauté ?'
      : 'How would this affect the local economy, jobs, the environment and community health?';
    if (key === 'S4-H') return this.fr
      ? 'Quels seraient les effets d’une mise en œuvre à l’échelle mondiale ?'
      : 'How would implementing this solution worldwide affect the economy, jobs, the environment and health?';
    return prompt.replace(/^(?:Cost|Coût) [12]\.\s*/, '')
      .replace(/\s+\((?:Answer|If |For this task|Répondez|Si |Pour cette tâche).*/i, '');
  }

  private buildCompleteWorkHtml(): string {
    const sections: string[] = [];
    const description = this.currentSolution?.description || '';
    if (this.hasMeaningfulStepAnswer(description)) {
      sections.push(`<h1 data-overview>${this.fr ? 'Présentation' : 'Overview'}</h1>`, this.exportHtml(description));
    }

    this.questionsTitles.slice(0, 4).forEach((keys, step) => {
      const answers: string[] = [];
      keys.forEach((key, index) => {
        const answer = String(this.currentSolution.status?.[key] || '');
        if (!this.hasMeaningfulStepAnswer(answer)) return;
        const prompt = this.exportPrompt(key, this.normalizeWhitespace(this.AllQuestions[step]?.[index] || key));
        answers.push(
          `<h3 data-question="${step + 1}.${index + 1}">${step + 1}.${index + 1}  ${this.escapeHtml(prompt)}</h3>`,
          this.exportHtml(answer)
        );
      });
      if (!answers.length) return;
      const name = this.getStepDisplayTitle(this.steps[step]);
      sections.push(`<h1 data-step="${step + 1}">${this.fr ? 'Étape' : 'Step'} ${step + 1} · ${this.escapeHtml(name)}</h1>`, ...answers);
    });
    if (this.canExportDraft) {
      sections.push(
        `<h1 data-step="5">${this.fr ? 'Étape 5 · Synthèse stratégique' : 'Step 5 · Strategy review'}</h1>`,
        this.exportHtml(this.exportDraftHtml)
      );
    }
    return sections.join('\n');
  }

  private buildDraftFileName(extension: 'pdf' | 'docx'): string {
    const title = (this.currentSolution?.title || 'current-draft').toLowerCase();
    const safeTitle = title.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `${safeTitle || 'current-draft'}.${extension}`;
  }

  private buildCompleteWorkFileName(extension: 'pdf' | 'docx'): string {
    const title = (this.currentSolution?.title || 'solution').toLowerCase();
    const safeTitle = title
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `${safeTitle || 'solution'}-complete-work.${extension}`;
  }

  private solutionTimestampMillis(value: any): number {
    const direct = value?.toMillis?.();
    if (Number.isFinite(direct)) {
      return Number(direct);
    }

    const date = value?.toDate?.() || (value ? new Date(value) : null);
    const millis = date?.getTime?.();
    return Number.isFinite(millis) ? Number(millis) : 0;
  }

  private buildReportFileName(extension: 'pdf' | 'docx'): string {
    const title = (this.currentSolution?.title || 'report').toLowerCase();
    const reportType = (this.getReportTypeForExport()?.id || 'report').toLowerCase();
    const safeTitle = title.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const safeType = reportType.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `${safeTitle || 'report'}-${safeType || 'report'}.${extension}`;
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    if (typeof document === 'undefined') {
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  private textToHtml(value: string): string {
    if (!value) {
      return '';
    }
    const lines = value.split('\n').map((line) => line.trim());
    return lines
      .map((line) => (line ? `<p>${this.escapeHtml(line)}</p>` : ''))
      .join('');
  }

  private buildStudioWordBlocks({root, photos}: StudioContent): DraftDocxBlock[] {
    const blocks: DraftDocxBlock[] = [];
    const word = this.docx!;
    const addPhoto = (image: Element) => {
      const item = photos.get(image.getAttribute('src') || '');
      if (!item) {
        blocks.push(this.draftCaption(this.fr ? 'Image indisponible' : 'Image unavailable'));
        return;
      }
      const scale = Math.min(1, 560 / item.w, 660 / item.h);
      blocks.push(new word.Paragraph({
        alignment: word.AlignmentType.CENTER,
        spacing: { before: 140, after: 120 },
        children: [new word.ImageRun({
          data: item.data, type: 'jpg',
          transformation: { width: Math.round(item.w * scale), height: Math.round(item.h * scale) },
        })],
      }));
    };

    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent?.trim()) blocks.push(this.draftBodyParagraph(node.textContent.trim()));
        return;
      }
      if (!(node instanceof HTMLElement) || node.matches('style,script,template,noscript')) return;
      const tag = node.tagName.toLowerCase();
      const text = this.extractElementText(node);
      if (tag === 'img') {
        addPhoto(node);
      } else if (tag === 'table') {
        const table = this.buildDraftDocxTable(node as HTMLTableElement);
        if (table) blocks.push(table, this.draftSpacer(120));
      } else if (tag === 'figcaption') {
        blocks.push(this.draftCaption(text));
      } else if (node.hasAttribute('data-question')) {
        blocks.push(new word.Paragraph({
          keepNext: true, spacing: { before: 160, after: 80 },
          children: [new word.TextRun({text, font: 'Arial', size: 20, color: '536861'})],
        }));
      } else if (/^h[1-6]$/.test(tag)) {
        const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
        if (text) blocks.push(new word.Paragraph({
          heading: level === 1 ? word.HeadingLevel.HEADING_1 : level === 2 ? word.HeadingLevel.HEADING_2 : word.HeadingLevel.HEADING_3,
          keepNext: true,
          children: [new word.TextRun({text, font: 'Georgia', size: level === 1 ? 34 : level === 2 ? 30 : 25,
            color: '182D2A', bold: false})],
        }));
      } else if (tag === 'li') {
        const own = node.cloneNode(true) as HTMLElement;
        own.querySelectorAll('ul,ol').forEach(list => list.remove());
        const label = this.extractElementText(own);
        if (label) blocks.push(new word.Paragraph({
          numbering: {reference: node.parentElement?.tagName === 'OL' ? 'draft-numbers' : 'draft-bullets', level: 0},
          spacing: { before: 40, after: 90, line: 300 },
          children: own.querySelector('a,strong,b') ? this.wordCellRuns(own, 21) : this.buildDocxLinkedRuns(label, {size: 21}),
        }));
        own.querySelectorAll('img').forEach(addPhoto);
        node.querySelectorAll(':scope > ul, :scope > ol').forEach(visit);
      } else if (node.matches('ul,ol,figure') || node.querySelector('p,figure,div,blockquote,ul,ol,table,h1,h2,h3')) {
        node.childNodes.forEach(visit);
      } else {
        const runs: (TextRun | ExternalHyperlink)[] = [];
        const flush = () => {
          if (runs.length) blocks.push(new word.Paragraph({children: runs.splice(0)}));
        };
        const addRun = (child: Node, bold = false, italics = false, link = '') => {
          if (child.nodeType === Node.TEXT_NODE) {
            const run = new word.TextRun({text: child.textContent || '', bold, italics,
              ...(link ? {color: '11695D', underline: {}} : {})});
            runs.push(link ? new word.ExternalHyperlink({link, children: [run]}) : run);
          } else if (child instanceof Element && !child.matches('script,style,template,noscript')) {
            if (child.matches('img')) { flush(); addPhoto(child); return; }
            if (child.matches('br')) { runs.push(new word.TextRun({break: 1})); return; }
            const href = child.getAttribute('href') || '';
            child.childNodes.forEach(n => addRun(n, bold || child.matches('b,strong'),
              italics || child.matches('i,em,blockquote'), /^https?:\/\//i.test(href) ? href : link));
          }
        };
        addRun(node);
        flush();
      }
    };
    root.childNodes.forEach(visit);
    return blocks;
  }

  private extractElementText(element: HTMLElement): string {
    return this.normalizeWhitespace(element.textContent || '');
  }

  private buildDraftDocxTable(tableElement: HTMLTableElement): Table | null {
    const rowElements = Array.from(tableElement.querySelectorAll('tr'));
    if (!rowElements.length) {
      return null;
    }

    const rows = rowElements.map(row => Array.from(row.children)).filter(cells => cells.some(cell => cell.textContent?.trim()));
    if (!rows.length) return null;
    const header = rows[0].some(cell => cell.tagName === 'TH');

    const columnCount = Math.max(...rows.map(row => row.length), 1);
    const widths = this.equalColumnWidths(9360, columnCount);

    return new this.docx!.Table({
      width: { size: 9360, type: this.docx!.WidthType.DXA },
      columnWidths: widths,
      rows: rows.map((cells, rowIndex) =>
        new this.docx!.TableRow({
          tableHeader: rowIndex === 0 && header,
          children: widths.map((width, cellIndex) => {
            const cell = cells[cellIndex];
            const isHeader = rowIndex === 0 && header;
            return new this.docx!.TableCell({
              width: { size: width, type: this.docx!.WidthType.DXA },
              borders: this.draftBorders('CBD5E1'),
              shading: { fill: isHeader ? 'EAF2EF' : rowIndex % 2 === 0 ? 'F8FAF9' : 'FFFFFF', type: this.docx!.ShadingType.CLEAR },
              verticalAlign: this.docx!.VerticalAlign.CENTER,
              margins: { top: 120, bottom: 120, left: 140, right: 140 },
              children: [
                new this.docx!.Paragraph({
                  spacing: { before: 0, after: 0, line: 260 },
                  children: cell ? this.wordCellRuns(cell, isHeader ? 18 : 20, isHeader) : [],
                }),
              ],
            });
          }),
        })
      ),
    });
  }

  private clampText(value: string, limit: number): string {
    if (!value) {
      return '';
    }
    return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
  }
}
