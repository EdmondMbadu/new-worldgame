import { AfterViewInit, Component, ElementRef, HostListener, Input, NgZone, OnDestroy, OnInit, ViewChild, ViewChildren, QueryList } from '@angular/core';
import { Router, NavigationEnd, Route } from '@angular/router';
import type jsPDF from 'jspdf';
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
import { firstValueFrom, Subscription } from 'rxjs';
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
import type { AlignmentType, Document, ExternalHyperlink, Footer, ImageRun, Paragraph, Table, TextRun } from 'docx';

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

interface ReportPdfCacheEntry {
  key: string;
  filename: string;
  blob: Blob;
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

interface ReportGroup {
  id: string;
  label: string;
}

interface ImpactBmcTableData {
  problemStatement: string;
  missionStatement: string;
  keyPartners: string;
  keyActivities: string;
  valueProposition: string;
  stakeholderRelationships: string;
  stakeholderSegments: string;
  keyResources: string;
  channels: string;
  costStructure: string;
  revenueStreams: string;
  intendedImpact: string;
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
    styleUrls: ['./playground-steps.component.css', './solution-journey.css', './studio.css'],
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
  showTeamDiscussionPreview = false;
  showTeamMembersList = true;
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
  private evaluatorInviteSearchTimeout: any;
  private teamPresenceSub?: Subscription;
  private teamTypingSub?: Subscription;
  private discussionUnreadSub?: Subscription;
  private discussionToastTimeout?: ReturnType<typeof setTimeout>;
  private teamPresenceTriggerCleanup?: () => void;
  private teamDiscussionTriggerCleanup?: () => void;
  private teamPresenceDragCleanup?: () => void;
  private readonly teamPresencePositionStorageKey =
    'playground-team-presence-position-v1';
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
        'Final Review and update order of things',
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
          'Review Your Entire Strategy, Preview it, Add what you think might be missing, add Title, Names of Team members, Format it for publication.',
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
          `Relisez l'ensemble de votre stratégie, prévisualisez-la, ajoutez ce qui pourrait manquer, ajoutez un titre, les noms des membres de l'équipe, et mettez-la en forme pour la publication.`,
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
  currentDraftHtml = '';
  currentDraftText = '';
  stepProgress: StepProgressSummary[] = [];
  private aiFeedbackDocSub?: Subscription;
  reportLoading = false;
  reportStatus = '';
  reportError = '';
  reportText = '';
  reportFormatted = '';
  showReportModal = false;
  reportInstruction = '';
  selectedReportTypeId = 'funding-sources';
  policyBriefContext: PolicyBriefContext = { audience: '', jurisdiction: '', decision: '' };
  policyBriefScope: PolicyBriefScope['mode'] = 'whole-strategy';
  policyBriefFocus = '';
  policyBrief: PolicyBrief | null = null;
  private reportResultTypeId = '';
  private reportDocSub?: Subscription;
  private reportTimeoutHandle?: ReturnType<typeof setTimeout>;
  private docx?: DocxModule;

  private async loadDocx(): Promise<DocxModule> {
    return this.docx ??= await import('docx');
  }

  private reportPdfCache: ReportPdfCacheEntry | null = null;
  private reportPdfBuildPromise: Promise<ReportPdfCacheEntry> | null = null;
  private reportPdfBuildKey = '';

  // Download loading states
  downloadingDraftPdf = false;
  downloadingDraftDocx = false;
  downloadingReportPdf = false;
  downloadingReportDocx = false;
  downloadingFeedbackPdf = false;
  reportDownloadStatus = '';
  pendingDraftExportFormat: 'pdf' | 'docx' | null = null;
  exportingCompleteWork = false;
  reportGroupState: Record<string, boolean> = {
    funder: true,
    summary: false,
    teacher: false,
    social: false,
    article: false,
    conference: false,
    youtube: false,
  };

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
  showAiEvaluatorDropdown = false;
  posterIndex: number | null = null;
  @ViewChild('stepViewport') private stepViewport?: ElementRef<HTMLElement>;
  @ViewChild('studio') private studio?: ElementRef<HTMLElement>;
  @ViewChild('studioOptions') private studioOptions?: ElementRef<HTMLElement>;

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
      en: { title: 'Report', hint: 'Briefs & more' },
      fr: { title: 'Rapport', hint: 'Notes et plus' },
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8m-8 4h5',
    },
    {
      id: 'presentation',
      en: { title: 'Slide deck', hint: 'PowerPoint' },
      fr: { title: 'Diaporama', hint: 'PowerPoint' },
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
    if (this.studioActivePanel === tool) {
      this.closeStudioTool();
      return;
    }
    this.studioActivePanel = tool;
    requestAnimationFrame(() => {
      const panel = this.studioOptions?.nativeElement;
      if (!panel || this.studioActivePanel !== tool) return;
      panel.focus({ preventScroll: true });
      if (panel.getBoundingClientRect().top > window.innerHeight - 220) {
        panel.scrollIntoView({ block: 'start' });
      }
    });
  }

  closeStudioTool() {
    this.studio?.nativeElement.querySelector<HTMLElement>('[aria-expanded="true"].studio-tool')?.focus();
    this.studioActivePanel = null;
  }
  showFeedbackResults = false;

  // Presentation generation state
  presentationLoading = false;
  presentationStatus = '';
  presentationError = '';
  presentationGoogleSlidesUrl = '';
  presentationPptxUrl = '';
  presentationReady = false;
  private presentationRequestSub?: Subscription;

  // Infographic generation state
  infographicLoading = false;
  infographicStatus = '';
  infographicError = '';
  infographicImageUrl = '';
  showInfographicResults = false;
  downloadingInfographic = false;
  private infographicDocSub?: Subscription;
  @ViewChild('aiEvaluatorDropdownRef') aiEvaluatorDropdownRef?: ElementRef;
  @ViewChild('teamPresenceMenuRef') teamPresenceMenuRef?: ElementRef;
  @ViewChild('teamPresenceDragHandleRef', { static: true })
  teamPresenceDragHandleRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('teamPresenceTriggerRef', { static: true })
  teamPresenceTriggerRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('teamPresencePanelRef', { static: true })
  teamPresencePanelRef?: ElementRef<HTMLElement>;
  @ViewChild('teamDiscussionPreviewTriggerRef', { static: true })
  teamDiscussionPreviewTriggerRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('teamDiscussionPreviewPanelRef', { static: true })
  teamDiscussionPreviewPanelRef?: ElementRef<HTMLElement>;
  @ViewChild('discussionToastRef') discussionToastRef?: ElementRef<HTMLElement>;
  @ViewChildren(PlaygroundStepComponent) playgroundStepComponents!: QueryList<PlaygroundStepComponent>;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.showAiEvaluatorDropdown && this.aiEvaluatorDropdownRef) {
      const clickedInside = this.aiEvaluatorDropdownRef.nativeElement.contains(event.target);
      if (!clickedInside) {
        this.showAiEvaluatorDropdown = false;
      }
    }

    if (this.showTeamPresencePanel && this.teamPresenceMenuRef) {
      const clickedInside = this.teamPresenceMenuRef.nativeElement.contains(event.target);
      if (!clickedInside) {
        this.showTeamPresencePanel = false;
        this.showTeamDiscussionPreview = false;
      }
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.showTeamPresencePanel = false;
    this.showTeamDiscussionPreview = false;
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
      this.roles = this.currentSolution.roles || {};
      this.refreshStepProgress();
      this.updateDiscussionPreview(this.currentSolution.discussion);
      this.updateCurrentDraftText();

      const nextTeamRosterSignature = JSON.stringify({
        emails: this.getSolutionTeamEmails().sort(),
        roles: this.roles,
      });
      const teamRosterChanged =
        nextTeamRosterSignature !== this.teamRosterSignature;
      this.teamRosterSignature = nextTeamRosterSignature;

      if (teamRosterChanged) {
        void this.getMembers();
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
    const trigger = this.teamPresenceTriggerRef?.nativeElement;
    if (!trigger) return;

    const onTriggerClick = (event: Event) => {
      event.stopPropagation();

      if (this.showTeamPresencePanel) {
        // Closing can use the normal Angular path; opening is the interaction
        // where first-use rendering latency is noticeable.
        this.ngZone.run(() => this.toggleTeamPresencePanel(event));
        return;
      }

      // Make the already-rendered panel visible without running change
      // detection across this large editor. Angular will reconcile the same
      // state on the next normal update.
      this.showTeamPresencePanel = true;
      this.applyTeamPresencePanelDomState(true);
      this.dismissDiscussionToast();
      this.discussionToastRef?.nativeElement.style.setProperty('display', 'none');
    };

    this.ngZone.runOutsideAngular(() => {
      trigger.addEventListener('click', onTriggerClick);
    });
    this.teamPresenceTriggerCleanup = () =>
      trigger.removeEventListener('click', onTriggerClick);

    const discussionTrigger =
      this.teamDiscussionPreviewTriggerRef?.nativeElement;
    if (!discussionTrigger) return;

    const onDiscussionTriggerClick = (event: Event) => {
      event.stopPropagation();
      this.showTeamDiscussionPreview = !this.showTeamDiscussionPreview;
      this.applyTeamDiscussionPreviewDomState(
        this.showTeamDiscussionPreview
      );
    };

    this.ngZone.runOutsideAngular(() => {
      discussionTrigger.addEventListener('click', onDiscussionTriggerClick);
    });
    this.teamDiscussionTriggerCleanup = () =>
      discussionTrigger.removeEventListener(
        'click',
        onDiscussionTriggerClick
      );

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
      const triggerHeight = Math.max(trigger.offsetHeight, 44);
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
      menu.classList.toggle(
        'team-presence-menu--open-up',
        top + triggerHeight + 320 > window.innerHeight
      );
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.style.right = 'auto';
      menu.style.setProperty('--team-menu-top', `${top}px`);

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
        'team-presence-menu--align-left',
        'team-presence-menu--open-up'
      );
      menu.style.removeProperty('left');
      menu.style.removeProperty('top');
      menu.style.removeProperty('right');
      menu.style.removeProperty('--team-menu-top');
      if (clearSavedPosition) {
        try {
          window.localStorage.removeItem(this.teamPresencePositionStorageKey);
        } catch {
          // Ignore storage restrictions; the visual reset is already complete.
        }
      }
    };

    const restoreSavedPosition = () => {
      if (window.innerWidth <= 639) {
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
      if (!event.isPrimary || event.button !== 0 || window.innerWidth <= 639) {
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
      if (!movementKeys.includes(event.key) || window.innerWidth <= 639) return;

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

    const onWindowResize = () => {
      this.scrollToStep();
      if (window.innerWidth <= 639) {
        resetMenuPosition(false);
        return;
      }
      if (menu.classList.contains('team-presence-menu--dragged')) {
        const currentRect = menu.getBoundingClientRect();
        setMenuPosition(currentRect.left, currentRect.top, false);
      } else {
        restoreSavedPosition();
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
    };
  }

  reportGroups: ReportGroup[] = [
    { id: 'funder', label: 'Funder' },
    { id: 'policy', label: 'Policy' },
    { id: 'summary', label: 'Summary' },
    { id: 'teacher', label: 'Teacher' },
    { id: 'social', label: 'Social Media' },
    { id: 'article', label: 'Article' },
    { id: 'conference', label: 'Conference' },
    { id: 'youtube', label: 'YouTube' },
  ];

  reportTypes: ReportType[] = [
    {
      id: 'funding-sources',
      title: 'Funding Sources List',
      group: 'funder',
      instruction:
        'Research the web for real, current funding routes that fit this specific solution by topic, region, implementation stage, applicant type, and beneficiary group. Use a geographic ladder: exact city or local area, nearby counties/metro, state/region, then national programs with explicit thematic fit. Do not stop after 1-2 easy results; build a candidate pool across community foundations, city/state/federal grants, education/civic innovation programs, accelerators, challenge prizes, corporate social impact programs, and mission-aligned foundations, then return the strongest 8-10. Follow this structure: Cover Page, Funding Landscape Overview, Recommended Priority Targets, Funder Directory, Master Table, Contact Directory, and Annex. Each Funder Directory entry must include: A. Opportunity or program name, B. Funder or sponsor, C. Direct official link with the full https:// URL, D. Application URL if different from the main program page, E. Fit rationale, F. Eligibility, G. Deadline or cycle, H. Suggested ask or angle, I. Next action. The Master Table must include a Link column with the full URL. Do not output a "Quick Summary" heading. Exclude generic advice pages, broad directories, social media, search result pages, and opportunities that are clearly closed. If a cycle is unclear, say "Check current cycle" rather than inventing a date. Use concise, premium, human but professional language suitable for a PDF.',
      summary: 'A structured funding directory with prioritized targets and contacts.',
    },
    {
      id: 'business-model-canvas',
      title: 'Impact Business Model Canvas',
      group: 'summary',
      instruction:
        'Executive overview + Impact Business Model Canvas table only. No extra sections.',
      summary: 'Decision-ready Impact BMC with a concise executive overview.',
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
      summary: 'A complete plan with model, roadmap, budget, risks, metrics, and next actions.',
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
      summary: 'A crisp, one-page overview for quick decisions.',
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
    this.watchTeamTyping();
    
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

      if (feedbackDoc?.exists) {
        const data = feedbackDoc.data() as SavedAiFeedback;
        this.aiFeedbackText = data.feedbackText;
        this.aiFeedbackParsed = data.feedbackParsed;
        this.aiFeedbackFormatted = this.formatAiFeedback(data.feedbackText);
        
        // Restore the selected evaluator
        const savedEvaluator = this.aiEvaluatorOptions.find(
          ai => ai.collectionKey === data.evaluatorKey
        );
        if (savedEvaluator) {
          this.selectedAiEvaluator = savedEvaluator;
        }
      }
    } catch (error) {
      console.error('Error loading saved feedback:', error);
    }
  }

  private async saveFeedbackToFirestore() {
    if (!this.id || !this.aiFeedbackText) return;

    const feedbackData: SavedAiFeedback = {
      evaluatorName: this.selectedAiEvaluator.name,
      evaluatorKey: this.selectedAiEvaluator.collectionKey,
      evaluatorAvatar: this.selectedAiEvaluator.avatarPath,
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

    const members = await Promise.all(
      emails.map(async (email): Promise<User> => {
        try {
          const users = await firstValueFrom(this.auth.getUserFromEmail(email));
          return users?.[0] || { email };
        } catch {
          // Keep invited participants visible even if a profile cannot be loaded.
          return { email };
        }
      })
    );

    if (requestId !== this.teamRosterRequestId) return;

    this.teamMembers = members
      .filter(
        (member, index, all) =>
          !!member.email &&
          all.findIndex(
            (candidate) =>
              this.normalizeTeamEmail(candidate.email) ===
              this.normalizeTeamEmail(member.email)
          ) === index
      )
      .sort((a, b) => this.getTeamMemberName(a).localeCompare(this.getTeamMemberName(b)));

    this.teamMembers.forEach((member) => {
      const email = this.normalizeTeamEmail(member.email);
      if (this.normalizeTeamEmail(this.roles.facilitator) === email) {
        this.facilitator = member;
        this.currentUserIsFacilitator =
          this.normalizeTeamEmail(this.currentUser.email) === email;
      }
      if (this.normalizeTeamEmail(this.roles.teamLeader) === email) {
        this.teamLeader = member;
        this.currentUserIsTeamleader =
          this.normalizeTeamEmail(this.currentUser.email) === email;
      }
      if (this.normalizeTeamEmail(this.roles.factChecker) === email) {
        this.factChecker = member;
        this.currentUserIsFactChecker =
          this.normalizeTeamEmail(this.currentUser.email) === email;
      }
    });

    this.popupStyles = this.teamMembers.map(() => ({}));
    this.refreshTeamPresence();
  }

  toggleTeamPresencePanel(event?: Event): void {
    // Keep this interaction independent from the document-level outside-click
    // listener so one pointer action can only toggle the panel once.
    event?.stopPropagation();
    this.showTeamPresencePanel = !this.showTeamPresencePanel;
    this.applyTeamPresencePanelDomState(this.showTeamPresencePanel);
    if (this.showTeamPresencePanel) {
      this.dismissDiscussionToast();
    } else {
      this.showTeamDiscussionPreview = false;
      this.applyTeamDiscussionPreviewDomState(false);
    }
  }

  private applyTeamPresencePanelDomState(isOpen: boolean): void {
    const trigger = this.teamPresenceTriggerRef?.nativeElement;
    const panel = this.teamPresencePanelRef?.nativeElement;

    trigger?.setAttribute('aria-expanded', String(isOpen));
    trigger
      ?.querySelector('.team-presence-trigger__chevron')
      ?.classList.toggle('team-presence-trigger__chevron--open', isOpen);

    panel?.classList.toggle('team-presence-panel--open', isOpen);
    panel?.setAttribute('aria-hidden', String(!isOpen));
    if (isOpen) {
      panel?.removeAttribute('inert');
    } else {
      panel?.setAttribute('inert', '');
    }
  }

  toggleTeamDiscussionPreview(): void {
    this.showTeamDiscussionPreview = !this.showTeamDiscussionPreview;
    this.applyTeamDiscussionPreviewDomState(this.showTeamDiscussionPreview);
  }

  private applyTeamDiscussionPreviewDomState(isOpen: boolean): void {
    const trigger = this.teamDiscussionPreviewTriggerRef?.nativeElement;
    const panel = this.teamDiscussionPreviewPanelRef?.nativeElement;

    trigger?.setAttribute('aria-expanded', String(isOpen));
    trigger
      ?.querySelector('.team-discussion-preview__chevron')
      ?.classList.toggle('rotate-180', isOpen);

    panel?.classList.toggle('team-discussion-inline-preview--open', isOpen);
    panel?.setAttribute('aria-hidden', String(!isOpen));
    if (isOpen) {
      panel?.removeAttribute('inert');
    } else {
      panel?.setAttribute('inert', '');
    }
  }

  get discussionUnreadCount(): number {
    return this.discussionUnreadNotifications.length;
  }

  openTeamDiscussion(messageId?: string): void {
    this.showTeamPresencePanel = false;
    this.dismissDiscussionToast();

    const returnTo = `/playground-steps/${this.id}?step=${this.currentIndexDisplay}`;
    this.router.navigate(['/full-discussion', this.id], {
      queryParams: {
        returnTo,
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
          (notification) => notification.sourceDocPath === sourceDocPath
        );
      });
  }

  isTeamMemberOnline(user: User): boolean {
    return !!user.uid && this.onlineTeamUids.has(user.uid);
  }

  isTeamMemberTyping(user: User): boolean {
    return (
      !!user.uid &&
      this.typingTeamMembers.some((typingUser) => typingUser.uid === user.uid)
    );
  }

  isTeamMemberAnswering(user: User): boolean {
    return this.getTeamMemberTypingPresence(user)?.activity === 'solution';
  }

  get discussionTypingTeamMembers(): TypingPresence[] {
    return this.typingTeamMembers.filter(
      (typingUser) => typingUser.activity === 'discussion'
    );
  }

  get answeringTeamMembers(): TypingPresence[] {
    return this.typingTeamMembers.filter(
      (typingUser) => typingUser.activity === 'solution'
    );
  }

  get hasOnlyAnsweringActivity(): boolean {
    return (
      this.answeringTeamMembers.length > 0 &&
      this.discussionTypingTeamMembers.length === 0
    );
  }

  get teamTypingSubjectLabel(): string {
    if (!this.typingTeamMembers.length) return '';
    if (this.typingTeamMembers.length === 1) {
      const member = this.typingTeamMembers[0];
      const displayName = member.displayName.trim();
      const shortName = displayName.split(/\s+/)[0] || displayName;
      return this.isCurrentTypingPresence(member)
        ? this.currentLanguage === 'fr'
          ? 'Vous'
          : 'You'
        : shortName;
    }
    return this.currentLanguage === 'fr'
      ? `${this.typingTeamMembers.length} coéquipiers`
      : `${this.typingTeamMembers.length} teammates`;
  }

  get teamTypingActivityLabel(): string {
    if (!this.typingTeamMembers.length) return '';
    if (this.typingTeamMembers.length === 1) {
      const member = this.typingTeamMembers[0];
      const isCurrentUser = this.isCurrentTypingPresence(member);
      if (member.activity === 'solution') {
        const location = this.compactTypingLocation(member.locationLabel);
        return this.currentLanguage === 'fr'
          ? `${isCurrentUser ? 'répondez' : 'répond'} ${location}`
          : `answering ${location}`;
      }
      return this.currentLanguage === 'fr'
        ? `${isCurrentUser ? 'écrivez' : 'écrit'} dans la discussion`
        : 'typing in discussion';
    }
    if (this.hasOnlyAnsweringActivity) {
      return this.currentLanguage === 'fr'
        ? 'répondent maintenant'
        : 'answering now';
    }
    if (!this.answeringTeamMembers.length) {
      return this.currentLanguage === 'fr'
        ? 'écrivent dans la discussion'
        : 'typing in discussion';
    }
    return this.currentLanguage === 'fr'
      ? 'sont actifs maintenant'
      : 'active now';
  }

  get teamTypingAriaLabel(): string {
    const descriptions = this.typingTeamMembers.map((member) =>
      this.getTypingPresenceLabel(member, false)
    );
    return descriptions.join(
      this.currentLanguage === 'fr' ? ' ; ' : '; '
    );
  }

  get discussionTypingLabel(): string {
    const members = this.discussionTypingTeamMembers;
    if (!members.length) return '';
    if (members.length === 1) {
      const displayName = members[0].displayName.trim();
      const shortName = displayName.split(/\s+/)[0] || displayName;
      return this.currentLanguage === 'fr'
        ? `${shortName} écrit…`
        : `${shortName} is typing…`;
    }
    return this.currentLanguage === 'fr'
      ? `${members.length} personnes écrivent…`
      : `${members.length} people are typing…`;
  }

  get discussionTypingAriaLabel(): string {
    return this.discussionTypingTeamMembers
      .map((member) => this.getTypingPresenceLabel(member, false))
      .join(this.currentLanguage === 'fr' ? ' ; ' : '; ');
  }

  getTeamMemberTypingLabel(user: User): string {
    const typingPresence = this.getTeamMemberTypingPresence(user);
    return typingPresence
      ? this.getTypingPresenceLabel(typingPresence, true)
      : '';
  }

  private getTeamMemberTypingPresence(user: User): TypingPresence | undefined {
    if (!user.uid) return undefined;
    return this.typingTeamMembers.find(
      (typingUser) => typingUser.uid === user.uid
    );
  }

  private getTypingPresenceLabel(
    member: TypingPresence,
    compact: boolean
  ): string {
    const isCurrentUser = this.isCurrentTypingPresence(member);
    const name = compact
      ? ''
      : isCurrentUser
        ? this.currentLanguage === 'fr'
          ? 'Vous '
          : 'You are '
        : `${member.displayName.trim()} `;
    if (member.activity === 'solution') {
      const location =
        member.locationLabel ||
        (this.currentLanguage === 'fr' ? 'une question' : 'a question');
      return this.currentLanguage === 'fr'
        ? `${name}${isCurrentUser ? 'répondez' : 'répond'} · ${location}`
        : `${name}answering · ${location}`;
    }
    return this.currentLanguage === 'fr'
      ? `${name}${isCurrentUser ? 'écrivez' : 'écrit'} dans la discussion`
      : `${name}typing in Team Discussion`;
  }

  private compactTypingLocation(locationLabel?: string): string {
    const fallback =
      this.currentLanguage === 'fr' ? 'sur une question' : 'a question';
    return String(locationLabel || fallback)
      .replace(/\bQuestion\s+(\d+)/i, 'Q$1')
      .replace(/\s*·\s*/g, ' · ');
  }

  toggleTeamMembersList(): void {
    this.showTeamMembersList = !this.showTeamMembersList;
  }

  private isCurrentTypingPresence(member: TypingPresence): boolean {
    const currentUid =
      this.auth.currentUser?.uid || this.auth.currentAuthUid || '';
    return !!currentUid && member.uid === currentUid;
  }

  private watchTeamTyping(): void {
    if (!this.id) return;
    this.teamTypingSub?.unsubscribe();
    this.teamTypingSub = this.presence
      .watchTypingUsers$(`solution-${this.id}`)
      .subscribe((typingUsers) => {
        this.ngZone.run(() => {
          this.typingTeamMembers = typingUsers;
        });
      });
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

  getTeamMemberPresenceLabel(user: User): string {
    if (this.isTeamMemberOnline(user)) {
      return this.currentLanguage === 'fr' ? 'En ligne' : 'Online';
    }
    if (!user.uid) {
      return this.currentLanguage === 'fr' ? 'Invité' : 'Invited';
    }
    return this.currentLanguage === 'fr' ? 'Hors ligne' : 'Offline';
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

  private refreshTeamPresence(): void {
    const uids = this.teamMembers
      .map((member) => member.uid)
      .filter((uid): uid is string => !!uid);
    const fallbackLastActiveByUid = new Map<string, string | undefined>();

    this.teamMembers.forEach((member) => {
      if (member.uid) {
        fallbackLastActiveByUid.set(member.uid, member.lastActiveAt);
      }
    });

    this.teamPresenceSub?.unsubscribe();
    this.onlineTeamUids = new Set<string>();
    this.updateTeamPresenceSummary();
    this.teamPresenceSub = this.presence
      .watchOnlineUids$(uids, fallbackLastActiveByUid)
      .subscribe((onlineUids) => {
        this.onlineTeamUids = onlineUids;
        this.updateTeamPresenceSummary();
      });
  }

  private updateTeamPresenceSummary(): void {
    this.onlineTeamCount = this.teamMembers.reduce(
      (count, member) => count + (this.isTeamMemberOnline(member) ? 1 : 0),
      0
    );
    this.visibleTeamMembers = [...this.teamMembers]
      .sort((a, b) => Number(this.isTeamMemberOnline(b)) - Number(this.isTeamMemberOnline(a)))
      .slice(0, 4);
  }

  private getSolutionTeamEmails(): string[] {
    const emails = new Set<string>();
    const addEmail = (value: any) => {
      const candidate =
        value?.name ||
        value?.email ||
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
      ? 'Add Evaluator & Send Email'
      : 'Add Evaluator Only';
  }

  onEvaluatorInviteInputChange() {
    if (this.evaluatorInviteSearchTimeout) {
      clearTimeout(this.evaluatorInviteSearchTimeout);
    }

    this.evaluatorInviteError = '';
    this.evaluatorInviteStatus = '';
    this.selectedEvaluatorUser = null;

    const searchTerm = this.evaluatorInviteInput.toLowerCase().trim();
    if (!searchTerm) {
      this.evaluatorInviteSuggestions = [];
      this.showEvaluatorSuggestions = false;
      this.isSearchingEvaluators = false;
      return;
    }

    this.isSearchingEvaluators = true;
    this.evaluatorInviteSearchTimeout = setTimeout(() => {
      this.auth.searchUsers(searchTerm, 12).subscribe({
        next: (users) => {
          this.evaluatorInviteSuggestions = users || [];
          this.showEvaluatorSuggestions =
            this.evaluatorInviteSuggestions.length > 0;
          const exact = this.evaluatorInviteSuggestions.find(
            (user) => user.email?.toLowerCase() === searchTerm
          );
          if (exact) {
            this.selectedEvaluatorUser = exact;
          }
          this.isSearchingEvaluators = false;
        },
        error: (err) => {
          console.error('Evaluator search failed:', err);
          this.isSearchingEvaluators = false;
        },
      });
    }, 250);
  }

  hideEvaluatorSuggestions() {
    this.evaluatorInviteSearchTimeout = setTimeout(() => {
      this.showEvaluatorSuggestions = false;
    }, 200);
  }

  selectEvaluatorSuggestion(user: User) {
    this.evaluatorInviteInput = user.email || '';
    this.selectedEvaluatorUser = user;
    this.showEvaluatorSuggestions = false;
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
  toggleAiEvaluatorDropdown() {
    this.showAiEvaluatorDropdown = !this.showAiEvaluatorDropdown;
  }

  selectAiEvaluator(ai: AiEvaluatorOption) {
    this.selectedAiEvaluator = ai;
    this.showAiEvaluatorDropdown = false;
  }

  async requestAiFeedback() {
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

    this.resetAiFeedbackState();
    this.aiFeedbackText = '';
    this.aiFeedbackLoading = true;
    this.aiFeedbackStatus = `Sending your strategy to ${this.selectedAiEvaluator.name}...`;

    const docId = this.afs.createId();
    const collectionPath = `users/${this.auth.currentUser.uid}/${this.selectedAiEvaluator.collectionKey}/${docId}`;
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(collectionPath);

    this.aiFeedbackDocSub?.unsubscribe();
    this.aiFeedbackDocSub = docRef.valueChanges().subscribe((snapshot) => {
      if (!snapshot?.status) {
        return;
      }

      const state = snapshot.status.state;
      if (state === 'PROCESSING') {
        this.aiFeedbackStatus = 'Evaluating your solution...';
      } else if (state === 'COMPLETED') {
        this.aiFeedbackLoading = false;
        this.aiFeedbackStatus = '';
        this.aiFeedbackText = snapshot.response ?? '';
        this.aiFeedbackParsed = this.parseAiFeedback(this.aiFeedbackText);
        this.aiFeedbackFormatted = this.formatAiFeedback(this.aiFeedbackText);
        this.saveFeedbackToFirestore();
        this.aiFeedbackDocSub?.unsubscribe();
        // Auto-show feedback results and close the panel
        this.studioActivePanel = null;
        this.showFeedbackResults = true;
      } else if (state === 'ERRORED') {
        this.aiFeedbackLoading = false;
        this.aiFeedbackStatus = '';
        this.aiFeedbackError =
          snapshot.status?.message ||
          'We could not retrieve AI feedback. Please try again in a moment.';
        this.aiFeedbackDocSub?.unsubscribe();
      }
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

  async generateInfographic() {
    if (!this.auth.currentUser?.uid) {
      this.infographicError = 'Please sign in to generate an infographic.';
      return;
    }

    if (!this.currentDraftText) {
      this.infographicError = 'We need more solution details before generating an infographic.';
      return;
    }

    // Reset state
    this.infographicError = '';
    this.infographicImageUrl = '';
    this.infographicLoading = true;
    this.infographicStatus = 'Preparing your strategy summary...';

    // Build the infographic prompt based on solution data
    const prompt = this.buildInfographicPrompt();

    const docId = this.afs.createId();
    const collectionPath = `users/${this.auth.currentUser.uid}/infographics/${docId}`;
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(collectionPath);

    this.infographicDocSub?.unsubscribe();
    this.infographicDocSub = docRef.valueChanges().subscribe((snapshot) => {
      if (!snapshot?.status) {
        return;
      }

      const state = snapshot.status.state;
      if (state === 'PROCESSING') {
        this.infographicStatus = 'Creating your visual summary...';
      } else if (state === 'COMPLETED') {
        this.infographicLoading = false;
        this.infographicStatus = '';
        this.infographicImageUrl = snapshot.imageUrl ?? '';
        this.infographicDocSub?.unsubscribe();
        // Auto-show results and close the panel
        this.studioActivePanel = null;
        this.showInfographicResults = true;
      } else if (state === 'ERRORED') {
        this.infographicLoading = false;
        this.infographicStatus = '';
        this.infographicError =
          snapshot.status?.message ||
          'Could not generate the infographic. Please try again.';
        this.infographicDocSub?.unsubscribe();
      }
    });

    try {
      await docRef.set({
        prompt,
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
    this.presentationStatus = 'Preparing presentation request...';
    this.presentationGoogleSlidesUrl = '';
    this.presentationPptxUrl = '';
    this.presentationReady = false;

    const docId = this.afs.createId();
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(
      `users/${uid}/presentation-requests/${docId}`
    );

    this.presentationRequestSub?.unsubscribe();
    this.presentationRequestSub = docRef.valueChanges().subscribe((snap) => {
      if (!snap) {
        return;
      }

      const state = snap.status?.state;
      if (state === 'PROCESSING') {
        this.presentationStatus =
          snap.status?.message || 'Generating presentation...';
        return;
      }

      if (state === 'COMPLETED') {
        this.presentationLoading = false;
        this.presentationStatus =
          'Presentation ready. It was also added to Documents.';
        this.presentationReady = true;
        this.presentationGoogleSlidesUrl =
          snap.response?.googleSlidesEditUrl || snap.response?.googleSlidesUrl || '';
        this.presentationPptxUrl =
          snap.response?.downloadUrl || snap.response?.pptxDownloadURL || '';
        this.presentationRequestSub?.unsubscribe();
        return;
      }

      if (state === 'ERRORED') {
        this.presentationLoading = false;
        this.presentationStatus = '';
        this.presentationError =
          snap.status?.message ||
          snap.status?.error ||
          'Could not generate the presentation. Please try again.';
        this.presentationRequestSub?.unsubscribe();
      }
    });

    try {
      await docRef.set({
        solutionId,
        status: { state: 'QUEUED', message: 'Queued for generation.' },
        requestedAt: Date.now(),
        mode: 'google-slides-primary',
      });
      this.presentationStatus = 'Reading solution and documents...';
    } catch (error) {
      console.error('Presentation generation request failed', error);
      this.presentationLoading = false;
      this.presentationStatus = '';
      this.presentationError =
        'Unable to start presentation generation. Please retry.';
      this.presentationRequestSub?.unsubscribe();
    }
  }

  private buildInfographicPrompt(): string {
    const title = this.currentSolution.title || 'Strategy';
    const description = this.currentSolution.description || '';

    // Use the currentDraftText which contains the full solution content
    const strategyContent = this.currentDraftText.substring(0, 4000);

    return `Create a magnificent, information-rich infographic for this strategy.

TITLE: ${title}

OVERVIEW: ${description}

STRATEGY CONTENT:
${strategyContent}

Infographic requirements:
- Decide one big takeaway and make the whole design serve it.
- Use one strong hero visual, not a generic chart.
- Choose the best structure: timeline, flow, comparison, hierarchy, cycle, map, anatomy, ranking, isotype, or big-number.
- Translate any numbers into human-scale comparisons. If numbers are missing, mark them [VERIFY] instead of inventing facts.
- Keep the design cohesive: one palette, one icon style, one clear reading path.
- Do not put text, letters, numbers, headings, labels, captions, signs, or pseudo-text inside the generated image.
- Communicate with icons, arrows, scale, layout, color, and visual metaphor. Text can be handled outside the image.
- Make it beautiful, concise, credible, and legible at thumbnail size.
- Use teal/emerald with one warm accent, but avoid clutter and decorative chartjunk.`;
  }

  async downloadInfographic() {
    if (!this.infographicImageUrl || this.downloadingInfographic) {
      return;
    }

    this.downloadingInfographic = true;

    try {
      // Use direct URL download/open to avoid cross-origin fetch failures in production.
      const a = document.createElement('a');
      a.href = this.infographicImageUrl;
      const title = (this.currentSolution.title || 'strategy').replace(/[^a-z0-9]/gi, '-').toLowerCase();
      a.download = `${title}-infographic.png`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (error) {
      console.error('Failed to download infographic', error);
      this.infographicError = 'Could not open infographic download. Please try again.';
    } finally {
      this.downloadingInfographic = false;
    }
  }

  async downloadSolutionPdf() {
    if (this.downloadingFeedbackPdf) {
      return;
    }
    this.downloadingFeedbackPdf = true;

    try {
      await this.downloadSolutionPdfInternal();
    } finally {
      // Small delay to show loading state
      setTimeout(() => {
        this.downloadingFeedbackPdf = false;
      }, 500);
    }
  }

  private async downloadSolutionPdfInternal() {
    const { default: jsPDF } = await import('jspdf');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginLeft = 28;
    const marginRight = 28;
    const contentWidth = pageWidth - marginLeft - marginRight;
    let yPos = 0;

    // Premium color palette
    const colors = {
      primary: [13, 110, 102] as [number, number, number],      // deep teal
      gold: [166, 136, 85] as [number, number, number],         // muted gold accent
      dark: [18, 18, 18] as [number, number, number],           // near black
      text: [33, 33, 33] as [number, number, number],           // rich black for body
      textMedium: [66, 66, 66] as [number, number, number],     // medium gray
      textLight: [100, 100, 100] as [number, number, number],   // light gray
      muted: [140, 140, 140] as [number, number, number],       // muted
      line: [200, 200, 200] as [number, number, number],        // subtle line
      white: [255, 255, 255] as [number, number, number],
    };

    const checkPageBreak = (neededHeight: number): boolean => {
      if (yPos + neededHeight > pageHeight - 32) {
        pdf.addPage();
        yPos = 35;
        return true;
      }
      return false;
    };

    // Premium paragraph with Times font for body text
    const addBodyText = (text: string, indent: number = 0) => {
      pdf.setFont('times', 'normal');
      pdf.setFontSize(11.5);
      pdf.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
      const lines = pdf.splitTextToSize(text, contentWidth - indent);
      const lineHeight = 6.2; // generous line height
      
      lines.forEach((line: string) => {
        checkPageBreak(lineHeight + 2);
        pdf.text(line, marginLeft + indent, yPos);
        yPos += lineHeight;
      });
      yPos += 5;
    };

    // ═══════════════════════════════════════════════════════════
    // ELEGANT TITLE SECTION
    // ═══════════════════════════════════════════════════════════
    
    yPos = 45;

    // Title - elegant serif
    pdf.setFont('times', 'bold');
    pdf.setFontSize(26);
    pdf.setTextColor(colors.dark[0], colors.dark[1], colors.dark[2]);
    const titleText = this.currentSolution.title || 'Solution';
    const titleLines = pdf.splitTextToSize(titleText, contentWidth);
    titleLines.forEach((line: string) => {
      const titleWidth = pdf.getTextWidth(line);
      pdf.text(line, (pageWidth - titleWidth) / 2, yPos);
      yPos += 11;
    });

    yPos += 6;

    // Elegant ornamental divider
    pdf.setDrawColor(colors.gold[0], colors.gold[1], colors.gold[2]);
    pdf.setLineWidth(0.6);
    const dividerWidth = 40;
    pdf.line(pageWidth / 2 - dividerWidth / 2, yPos, pageWidth / 2 + dividerWidth / 2, yPos);
    // Small diamond accent
    pdf.setFillColor(colors.gold[0], colors.gold[1], colors.gold[2]);
    const diamondSize = 1.5;
    pdf.circle(pageWidth / 2, yPos, diamondSize, 'F');
    yPos += 14;

    // Author name - prominent
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(12);
    pdf.setTextColor(colors.textMedium[0], colors.textMedium[1], colors.textMedium[2]);
    const authorText = this.currentSolution.authorName || 'Unknown';
    const authorWidth = pdf.getTextWidth(authorText);
    pdf.text(authorText, (pageWidth - authorWidth) / 2, yPos);
    yPos += 8;

    // Team Members
    if (this.teamMembers.length > 0) {
      const memberNames = this.teamMembers.map(m => `${m.firstName || ''} ${m.lastName || ''}`.trim() || m.email || 'Unknown').join('  •  ');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(colors.muted[0], colors.muted[1], colors.muted[2]);
      const memberLines = pdf.splitTextToSize(memberNames, contentWidth - 30);
      memberLines.forEach((line: string) => {
        const lineWidth = pdf.getTextWidth(line);
        pdf.text(line, (pageWidth - lineWidth) / 2, yPos);
        yPos += 5;
      });
      yPos += 2;
    }

    // Date
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(colors.muted[0], colors.muted[1], colors.muted[2]);
    const dateText = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const dateWidth = pdf.getTextWidth(dateText);
    pdf.text(dateText, (pageWidth - dateWidth) / 2, yPos);
    yPos += 18;

    // Separator
    pdf.setDrawColor(colors.line[0], colors.line[1], colors.line[2]);
    pdf.setLineWidth(0.25);
    pdf.line(marginLeft, yPos, pageWidth - marginRight, yPos);
    yPos += 20;

    // ═══════════════════════════════════════════════════════════
    // AI FEEDBACK SECTION
    // ═══════════════════════════════════════════════════════════
    
    if (this.aiFeedbackText) {
      // Section header - two lines for prominence
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(colors.dark[0], colors.dark[1], colors.dark[2]);
      pdf.text('AI Evaluation', marginLeft, yPos);
      yPos += 6;
      
      // AI Name on its own line - italic, prominent
      pdf.setFont('times', 'italic');
      pdf.setFontSize(12);
      pdf.setTextColor(colors.primary[0], colors.primary[1], colors.primary[2]);
      pdf.text(this.selectedAiEvaluator.name, marginLeft, yPos);
      yPos += 14;

      // Scores - refined layout
      if (this.aiFeedbackParsed.scores.length > 0) {
        this.aiFeedbackParsed.scores.forEach(score => {
          checkPageBreak(12);
          
          // Label
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(10.5);
          pdf.setTextColor(colors.textMedium[0], colors.textMedium[1], colors.textMedium[2]);
          pdf.text(score.label, marginLeft + 4, yPos);
          
          if (score.scoreValue) {
            // Score value - bold and prominent
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(11);
            pdf.setTextColor(colors.primary[0], colors.primary[1], colors.primary[2]);
            pdf.text(`${score.scoreValue}/10`, marginLeft + 58, yPos);
            
            // Reason - elegant italic
            if (score.reason) {
              pdf.setFont('times', 'italic');
              pdf.setFontSize(10);
              pdf.setTextColor(colors.textLight[0], colors.textLight[1], colors.textLight[2]);
              const reasonLines = pdf.splitTextToSize(score.reason, contentWidth - 75);
              pdf.text(reasonLines[0], marginLeft + 75, yPos);
              if (reasonLines.length > 1) {
                yPos += 5;
                reasonLines.slice(1).forEach((line: string) => {
                  pdf.text(line, marginLeft + 4, yPos);
                  yPos += 5;
                });
              }
            }
          }
          yPos += 7.5;
        });
        yPos += 8;
      }

      // Recommendations
      if (this.aiFeedbackParsed.improvements.length > 0) {
        checkPageBreak(18);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(colors.dark[0], colors.dark[1], colors.dark[2]);
        pdf.text('Recommendations', marginLeft, yPos);
        yPos += 10;

        this.aiFeedbackParsed.improvements.forEach((tip, idx) => {
          checkPageBreak(14);
          
          // Number
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(10);
          pdf.setTextColor(colors.primary[0], colors.primary[1], colors.primary[2]);
          pdf.text(`${idx + 1}.`, marginLeft + 4, yPos);
          
          // Tip text - Times for readability
          pdf.setFont('times', 'normal');
          pdf.setFontSize(11);
          pdf.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
          const tipLines = pdf.splitTextToSize(tip, contentWidth - 18);
          tipLines.forEach((line: string, lineIdx: number) => {
            if (lineIdx > 0) checkPageBreak(6);
            pdf.text(line, marginLeft + 14, yPos);
            yPos += 5.8;
          });
          yPos += 4;
        });
        yPos += 5;
      }

      // Readiness Level - highlighted
      if (this.aiFeedbackParsed.readinessLevel) {
        checkPageBreak(18);
        
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(colors.textMedium[0], colors.textMedium[1], colors.textMedium[2]);
        pdf.text('READINESS LEVEL', marginLeft, yPos);
        yPos += 6;
        
        pdf.setFont('times', 'bold');
        pdf.setFontSize(13);
        pdf.setTextColor(colors.primary[0], colors.primary[1], colors.primary[2]);
        pdf.text(this.aiFeedbackParsed.readinessLevel, marginLeft, yPos);
        
        if (this.aiFeedbackParsed.readinessDetails) {
          yPos += 6;
          pdf.setFont('times', 'italic');
          pdf.setFontSize(10.5);
          pdf.setTextColor(colors.textLight[0], colors.textLight[1], colors.textLight[2]);
          const detailLines = pdf.splitTextToSize(this.aiFeedbackParsed.readinessDetails, contentWidth);
          detailLines.forEach((line: string) => {
            pdf.text(line, marginLeft, yPos);
            yPos += 5;
          });
        }
        yPos += 12;
      }

      // Elegant separator
      pdf.setDrawColor(colors.line[0], colors.line[1], colors.line[2]);
      pdf.setLineWidth(0.25);
      pdf.line(marginLeft, yPos, pageWidth - marginRight, yPos);
      yPos += 22;
    }

    // ═══════════════════════════════════════════════════════════
    // STRATEGY CONTENT - PREMIUM TYPOGRAPHY
    // ═══════════════════════════════════════════════════════════
    
    // Section header
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(colors.dark[0], colors.dark[1], colors.dark[2]);
    pdf.text('Strategy Overview', marginLeft, yPos);
    yPos += 12;

    // Content with premium Times typography
    if (this.currentSolution.strategyReview) {
      addBodyText(this.toPlainText(this.currentSolution.strategyReview));
    } else if (this.currentSolution.description) {
      addBodyText(this.toPlainText(this.currentSolution.description));
    } else {
      pdf.setFont('times', 'italic');
      pdf.setFontSize(11);
      pdf.setTextColor(colors.muted[0], colors.muted[1], colors.muted[2]);
      pdf.text('No strategy content available.', marginLeft, yPos);
      yPos += 10;
    }

    // ═══════════════════════════════════════════════════════════
    // ELEGANT FOOTER
    // ═══════════════════════════════════════════════════════════
    
    const totalPages = pdf.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      
      // Subtle footer line
      pdf.setDrawColor(colors.line[0], colors.line[1], colors.line[2]);
      pdf.setLineWidth(0.2);
      pdf.line(marginLeft, pageHeight - 16, pageWidth - marginRight, pageHeight - 16);
      
      // Footer text - refined
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(colors.muted[0], colors.muted[1], colors.muted[2]);
      pdf.text('Global Solutions Lab', marginLeft, pageHeight - 10);
      
      // Page number - elegant format
      pdf.setFont('times', 'italic');
      pdf.text(`${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    }

    // Download
    const filename = `${(this.currentSolution.title || 'solution').replace(/[^a-z0-9]/gi, '_')}.pdf`;
    pdf.save(filename);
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

  requestDraftExport(format: 'pdf' | 'docx'): void {
    if (this.isStrategyReviewBehindSteps) {
      this.pendingDraftExportFormat = format;
      return;
    }
    if (format === 'pdf') {
      void this.downloadCurrentDraftPdf();
    } else {
      void this.downloadCurrentDraftDocx();
    }
  }

  cancelPendingDraftExport(): void {
    this.pendingDraftExportFormat = null;
  }

  reviewStrategyChangesBeforeExport(): void {
    this.pendingDraftExportFormat = null;
    this.studioActivePanel = null;
    this.playgroundStepComponents?.first?.focusStrategySyncPanel();
  }

  exportCurrentDraftAnyway(): void {
    const format = this.pendingDraftExportFormat;
    this.pendingDraftExportFormat = null;
    if (format === 'pdf') {
      void this.downloadCurrentDraftPdf();
    } else if (format === 'docx') {
      void this.downloadCurrentDraftDocx();
    }
  }

  requestCompleteWorkExport(format: 'pdf' | 'docx'): void {
    this.pendingDraftExportFormat = format;
    void this.exportCompleteWork();
  }

  async exportCompleteWork(): Promise<void> {
    const format = this.pendingDraftExportFormat;
    if (!format || this.exportingCompleteWork) {
      return;
    }

    this.exportingCompleteWork = true;
    this.pendingDraftExportFormat = null;
    try {
      const title = this.currentSolution?.title || 'Untitled Solution';
      const completeHtml = this.buildCompleteWorkHtml();
      if (format === 'docx') {
        const { Packer } = await this.loadDocx();
        const blocks = await this.buildDocxParagraphsFromHtml(completeHtml);
        const doc = this.buildBeautifulDraftDocument(
          title,
          blocks,
          'Complete Body of Work',
          'Complete Body of Work'
        );
        const blob = await Packer.toBlob(doc);
        this.triggerDownload(blob, this.buildCompleteWorkFileName('docx'));
        return;
      }

      await this.renderPaginatedHtmlToPdf(
        this.buildStyledDraftPrintHtml(title, {
          bodyHtml: completeHtml,
          sectionLabel: 'Steps 1–4 and Strategy Review',
          documentHeading: 'Complete Body of Work',
          statusLabel: 'Complete work',
        }),
        this.buildCompleteWorkFileName('pdf')
      );
    } catch (error) {
      console.error('Complete-work export failed', error);
    } finally {
      this.exportingCompleteWork = false;
    }
  }

  async downloadCurrentDraftPdf() {
    if (!this.currentDraftText || this.downloadingDraftPdf) {
      return;
    }

    this.downloadingDraftPdf = true;
    try {
      await this.downloadCurrentDraftPdfWithImages();
    } catch (error) {
      console.error('Failed to export draft with images, falling back to text-only PDF.', error);
      await this.downloadCurrentDraftPdfTextOnly();
    } finally {
      this.downloadingDraftPdf = false;
    }
  }

  async downloadCurrentDraftDocx() {
    if (!this.currentDraftText || this.downloadingDraftDocx) {
      return;
    }

    this.downloadingDraftDocx = true;
    try {
      const { Packer } = await this.loadDocx();
      const title = this.currentSolution?.title || 'Untitled Solution';
      const contentBlocks = await this.buildDocxParagraphsFromHtml(this.currentDraftHtml);
      const doc = this.buildBeautifulDraftDocument(title, contentBlocks);

      const blob = await Packer.toBlob(doc);
      this.triggerDownload(blob, this.buildDraftFileName('docx'));
    } finally {
      this.downloadingDraftDocx = false;
    }
  }

  private buildBeautifulDraftDocument(
    title: string,
    contentBlocks: DraftDocxBlock[],
    sectionLabel = 'Step 5 Current Draft',
    documentHeading = 'Current Draft'
  ): Document {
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
            ...this.buildDraftCoverBlocks(title, documentHeading),
            new this.docx!.Paragraph({ children: [new this.docx!.PageBreak()] }),
            this.draftSectionLabel(sectionLabel, '0F766E'),
            this.draftHeading(documentHeading, 1),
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
            new this.docx!.TextRun({ text: 'Global Solutions Lab  ', size: 16, color: '6B7280', font: 'Arial' }),
            new this.docx!.TextRun({ text: '|  ', size: 16, color: 'CBD5E1', font: 'Arial' }),
            new this.docx!.ExternalHyperlink({
              link: 'https://newworld-game.org/',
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

  private buildDraftCoverBlocks(
    title: string,
    documentHeading = 'Current Draft'
  ): DraftDocxBlock[] {
    const author = this.getDraftAuthorName();
    const team = this.getDraftTeamNames();
    const dateStr = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const description = this.toPlainText(this.currentSolution?.description || '').slice(0, 520);

    return [
      this.draftSpacer(420),
      new this.docx!.Paragraph({
        alignment: this.docx!.AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [
          new this.docx!.TextRun({
            text: 'GLOBAL SOLUTIONS LAB DRAFT',
            font: 'Arial',
            size: 18,
            bold: true,
            color: '0F766E',
            allCaps: true,
            characterSpacing: 120,
          }),
        ],
      }),
      new this.docx!.Paragraph({
        alignment: this.docx!.AlignmentType.CENTER,
        spacing: { before: 80, after: 80 },
        children: [
          new this.docx!.TextRun({
            text: title,
            font: 'Arial',
            size: 48,
            bold: true,
            color: '111827',
          }),
        ],
      }),
      new this.docx!.Paragraph({
        alignment: this.docx!.AlignmentType.CENTER,
        border: { bottom: { style: this.docx!.BorderStyle.SINGLE, size: 8, color: '1D9E75' } },
        spacing: { before: 80, after: 220 },
        children: [new this.docx!.TextRun({ text: '', font: 'Arial', size: 4 })],
      }),
      this.draftMetadataTable([
        { label: 'Author', value: author || 'Unknown' },
        { label: 'Team', value: team || 'Individual draft' },
        { label: 'Generated', value: dateStr },
      ]),
      this.draftSpacer(260),
      this.draftCallout(
        documentHeading,
        description ||
          (documentHeading === 'Current Draft'
            ? 'This export packages the current Step 5 draft into a polished working document for review, sharing, and continued refinement.'
            : 'This export preserves the complete saved work from Steps 1–4 together with the current Strategy Review.'),
        'E1F5EE',
        '1D9E75',
        '085041'
      ),
      this.draftSpacer(260),
      this.draftMetadataTable([
        { label: 'Source', value: 'Playground Steps' },
        { label: 'Format', value: 'DOCX primary, PDF mirror' },
        { label: 'Status', value: documentHeading },
      ]),
    ];
  }

  private draftMetadataTable(items: { label: string; value: string }[]): Table {
    const widths = this.equalColumnWidths(9360, items.length);
    return new this.docx!.Table({
      width: { size: 9360, type: this.docx!.WidthType.DXA },
      columnWidths: widths,
      rows: [
        new this.docx!.TableRow({
          children: items.map((item, index) =>
            new this.docx!.TableCell({
              width: { size: widths[index], type: this.docx!.WidthType.DXA },
              borders: this.draftBorders('D8DEE4'),
              shading: { fill: index === 1 ? 'E6F1FB' : 'F8FAFC', type: this.docx!.ShadingType.CLEAR },
              verticalAlign: this.docx!.VerticalAlign.CENTER,
              margins: { top: 140, bottom: 140, left: 160, right: 160 },
              children: [
                new this.docx!.Paragraph({
                  alignment: this.docx!.AlignmentType.CENTER,
                  spacing: { after: 40 },
                  children: [
                    new this.docx!.TextRun({
                      text: item.label.toUpperCase(),
                      font: 'Arial',
                      size: 16,
                      bold: true,
                      color: index === 1 ? '185FA5' : '64748B',
                      allCaps: true,
                    }),
                  ],
                }),
                new this.docx!.Paragraph({
                  alignment: this.docx!.AlignmentType.CENTER,
                  children: [
                    new this.docx!.TextRun({
                      text: item.value,
                      font: 'Arial',
                      size: 20,
                      color: index === 1 ? '0F3F71' : '111827',
                      bold: true,
                    }),
                  ],
                }),
              ],
            })
          ),
        }),
      ],
    });
  }

  private draftCallout(label: string, body: string, fillColor: string, borderColor: string, textColor: string): Table {
    return new this.docx!.Table({
      width: { size: 9360, type: this.docx!.WidthType.DXA },
      columnWidths: [180, 9180],
      rows: [
        new this.docx!.TableRow({
          children: [
            new this.docx!.TableCell({
              width: { size: 180, type: this.docx!.WidthType.DXA },
              borders: { ...this.draftNoBorders(), left: { style: this.docx!.BorderStyle.SINGLE, size: 14, color: borderColor } },
              shading: { fill: fillColor, type: this.docx!.ShadingType.CLEAR },
              margins: { top: 100, bottom: 100, left: 80, right: 0 },
              children: [new this.docx!.Paragraph({ children: [] })],
            }),
            new this.docx!.TableCell({
              width: { size: 9180, type: this.docx!.WidthType.DXA },
              borders: this.draftNoBorders(),
              shading: { fill: fillColor, type: this.docx!.ShadingType.CLEAR },
              margins: { top: 150, bottom: 150, left: 220, right: 240 },
              children: [
                new this.docx!.Paragraph({
                  spacing: { after: 70 },
                  children: [
                    new this.docx!.TextRun({
                      text: label.toUpperCase(),
                      font: 'Arial',
                      size: 17,
                      bold: true,
                      color: textColor,
                      allCaps: true,
                      characterSpacing: 60,
                    }),
                  ],
                }),
                new this.docx!.Paragraph({
                  spacing: { line: 300 },
                  children: [
                    new this.docx!.TextRun({
                      text: body,
                      font: 'Arial',
                      size: 21,
                      color: textColor,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    });
  }

  private draftSectionLabel(text: string, color: string): Paragraph {
    return new this.docx!.Paragraph({
      spacing: { before: 80, after: 90 },
      children: [
        new this.docx!.TextRun({
          text: text.toUpperCase(),
          font: 'Arial',
          size: 17,
          bold: true,
          color,
          allCaps: true,
          characterSpacing: 100,
        }),
      ],
    });
  }

  private draftHeading(text: string, level: 1 | 2 | 3): Paragraph {
    return new this.docx!.Paragraph({
      heading: level === 1 ? this.docx!.HeadingLevel.HEADING_1 : level === 2 ? this.docx!.HeadingLevel.HEADING_2 : this.docx!.HeadingLevel.HEADING_3,
      children: [
        new this.docx!.TextRun({
          text,
          font: 'Arial',
          size: level === 1 ? 32 : level === 2 ? 28 : 23,
          bold: true,
          color: level === 1 ? '1F6B4C' : level === 2 ? '0F766E' : '185FA5',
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

  private draftListParagraph(text: string, ordered = false): Paragraph {
    return new this.docx!.Paragraph({
      numbering: { reference: ordered ? 'draft-numbers' : 'draft-bullets', level: 0 },
      spacing: { before: 40, after: 90, line: 300 },
      children: this.buildDocxLinkedRuns(text, { font: 'Arial', size: 21, color: '444441' }),
    });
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

  private draftNoBorders() {
    const border = { style: this.docx!.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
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

  private getDraftTeamNames(): string {
    return this.getDraftTeamNameList().join(', ');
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

  private buildBeautifulReportDocument(title: string, contentBlocks: DraftDocxBlock[]): Document {
    const blocks = contentBlocks.length
      ? contentBlocks
      : [this.draftBodyParagraph('No report content is available yet.', { italic: true, color: '6B7280' })];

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
            run: { size: 34, bold: true, font: 'Arial', color: '111827' },
            paragraph: { spacing: { before: 360, after: 140 }, outlineLevel: 0 },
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
            ...this.buildReportCoverBlocks(title),
            new this.docx!.Paragraph({ children: [new this.docx!.PageBreak()] }),
            this.draftSectionLabel('Generated Report', '0F766E'),
            this.draftHeading(this.getReportTypeForExport()?.title || 'Report', 1),
            ...blocks,
          ],
        },
      ],
    });
  }

  private buildReportCoverBlocks(title: string): DraftDocxBlock[] {
    const reportType = this.getReportTypeForExport()?.title || 'Report';
    const peopleMeta = this.getReportPeopleMetadata();
    const dateStr = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const context = this.clampText(
      this.getReportTypeForExport()?.summary ||
        this.reportInstruction ||
        'Generated from the current Step 5 draft and formatted for review, sharing, and follow-up action.',
      520
    );

    return [
      this.draftSpacer(980),
      new this.docx!.Paragraph({
        spacing: { after: 80 },
        children: [
          new this.docx!.TextRun({
            text: 'NEWWORLD GAME REPORT',
            font: 'Arial',
            size: 20,
            bold: true,
            color: '1F6B4C',
            allCaps: true,
            characterSpacing: 120,
          }),
        ],
      }),
      new this.docx!.Paragraph({
        spacing: { before: 40, after: 80 },
        children: [
          new this.docx!.TextRun({
            text: title,
            font: 'Arial',
            size: 58,
            bold: true,
            color: '1F6B4C',
          }),
        ],
      }),
      new this.docx!.Paragraph({
        spacing: { after: 180 },
        children: [
          new this.docx!.TextRun({
            text: reportType,
            font: 'Arial',
            size: 28,
            color: '163D2E',
          }),
        ],
      }),
      new this.docx!.Paragraph({
        border: { bottom: { style: this.docx!.BorderStyle.SINGLE, size: 14, color: '1F6B4C', space: 6 } },
        spacing: { after: 240 },
        children: [new this.docx!.TextRun({ text: '', font: 'Arial', size: 4 })],
      }),
      this.draftMetadataTable([
        { label: 'Solution', value: this.currentSolution?.title || 'Untitled Solution' },
        { label: 'Generated', value: dateStr },
        peopleMeta,
      ]),
      this.draftSpacer(300),
      this.draftCallout('Report Context', context, 'E6F1FB', '185FA5', '0F3F71'),
      this.draftSpacer(300),
      this.draftMetadataTable([
        { label: 'Source', value: 'Current draft' },
        { label: 'Format', value: 'PDF and Word export' },
      ]),
    ];
  }

  openReportModal() {
    this.showReportModal = true;
    const selected = this.getSelectedReportType();
    if (selected && !this.reportInstruction) {
      this.reportInstruction = selected.instruction;
    }
  }

  closeReportModal() {
    this.showReportModal = false;
  }

  selectReportType(report: ReportType) {
    this.selectedReportTypeId = report.id;
    this.reportInstruction = report.instruction;
    this.clearReportPdfCache();
  }

  getReportsByGroup(groupId: string): ReportType[] {
    return this.reportTypes.filter((type) => type.group === groupId);
  }

  toggleReportGroup(groupId: string) {
    this.reportGroupState[groupId] = !this.reportGroupState[groupId];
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
      instruction: this.reportInstruction || POLICY_BRIEF_REPORT.instruction,
    };
  }

  async generateReport() {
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

    this.resetReportState();
    this.reportLoading = true;
    this.reportResultTypeId = reportType?.id || '';
    this.reportStatus = reportType
      ? `Generating ${reportType.title}...`
      : 'Generating report...';

    const docId = this.afs.createId();
    const collectionPath = `users/${this.auth.currentUser.uid}/report-requests/${docId}`;
    const docRef: AngularFirestoreDocument<any> = this.afs.doc(collectionPath);

    this.reportDocSub?.unsubscribe();
    if (this.reportTimeoutHandle) {
      clearTimeout(this.reportTimeoutHandle);
    }
    this.reportTimeoutHandle = setTimeout(() => {
      this.reportLoading = false;
      this.reportStatus = '';
      this.reportError =
        'Report generation took too long. Please retry.';
      this.reportDocSub?.unsubscribe();
    }, isPolicyBrief ? 550000 : 125000);

    this.reportDocSub = docRef.valueChanges().subscribe((snapshot) => {
      if (!snapshot?.status) {
        return;
      }

      const state = snapshot.status.state;
      if (state === 'PROCESSING') {
        this.reportStatus = snapshot.status.message || 'AI is writing your report...';
      } else if (state === 'COMPLETED') {
        if (this.reportTimeoutHandle) {
          clearTimeout(this.reportTimeoutHandle);
          this.reportTimeoutHandle = undefined;
        }
        this.reportLoading = false;
        this.reportStatus = '';
        try {
          this.policyBrief = isPolicyBrief ? parsePolicyBrief(snapshot.policyBrief) : null;
        } catch {
          this.reportError = 'The policy brief is incomplete or has invalid citations. Please generate it again.';
          this.reportDocSub?.unsubscribe();
          return;
        }
        this.reportText = this.policyBrief
          ? policyBriefToText(this.policyBrief)
          : this.sanitizeGeneratedReportText(snapshot.response ?? '');
        this.reportFormatted = this.formatAiFeedback(this.reportText);
        this.reportDocSub?.unsubscribe();
      } else if (state === 'ERRORED') {
        if (this.reportTimeoutHandle) {
          clearTimeout(this.reportTimeoutHandle);
          this.reportTimeoutHandle = undefined;
        }
        this.reportLoading = false;
        this.reportStatus = '';
        this.reportError =
          snapshot.status?.message ||
          snapshot.status?.error ||
          'We could not generate the report. Please try again in a moment.';
        this.reportDocSub?.unsubscribe();
      }
    });

    try {
      await docRef.set({ prompt, reportTypeId: reportType?.id || 'custom', ...(policyBriefRequest ? { policyBriefRequest } : {}) });
      this.showReportModal = false;
    } catch (error) {
      console.error('Report generation request failed', error);
      if (this.reportTimeoutHandle) {
        clearTimeout(this.reportTimeoutHandle);
        this.reportTimeoutHandle = undefined;
      }
      this.reportLoading = false;
      this.reportStatus = '';
      this.reportError = 'Unable to reach the AI right now. Please retry.';
      this.reportDocSub?.unsubscribe();
    }
  }

  async downloadReportPdf() {
    if (!this.reportText || this.downloadingReportPdf) {
      return;
    }
    this.downloadingReportPdf = true;
    this.reportDownloadStatus = this.reportPdfCache
      ? 'Opening prepared PDF...'
      : 'Preparing PDF export...';
    let success = false;
    try {
      await this.waitForUiPaint();
      const entry = await this.getOrBuildReportPdf(true);
      this.triggerDownload(entry.blob, entry.filename);
      success = true;
      this.reportDownloadStatus = 'PDF download ready.';
    } catch (error) {
      console.error('Report PDF export failed', error);
      this.reportDownloadStatus = 'PDF export failed. Please try again.';
      this.reportError = 'Could not prepare the PDF. Please try again.';
    } finally {
      setTimeout(() => {
        this.downloadingReportPdf = false;
        this.reportDownloadStatus = success ? '' : this.reportDownloadStatus;
      }, 500);
    }
  }

  async downloadReportDocx() {
    if (!this.reportText || this.downloadingReportDocx) {
      return;
    }

    this.downloadingReportDocx = true;
    this.reportDownloadStatus = 'Preparing Word export...';
    let success = false;
    try {
      await this.waitForUiPaint();
      const { Packer } = await this.loadDocx();
      const isImpactBmcReport = this.getReportTypeForExport()?.id === 'business-model-canvas';
      let doc: Document;

      if (this.getReportTypeForExport()?.id === 'policy-brief' && this.policyBrief) {
        const { buildPolicyBriefDocx } = await import('src/app/utils/policy-brief-export');
        doc = buildPolicyBriefDocx(this.policyBrief);
      } else if (isImpactBmcReport) {
        this.reportDownloadStatus = 'Formatting Business Model Canvas...';
        await this.waitForUiPaint();
        const parsed = this.parseImpactBmcReport(this.reportText);
        const children = this.buildImpactBmcDocxBlocks(parsed);
        doc = this.buildBeautifulReportDocument(this.buildReportTitle(), children);
      } else {
        this.reportDownloadStatus = 'Formatting report document...';
        await this.waitForUiPaint();
        const title = this.buildReportTitle();
        const cleaned = this.normalizeReportText(this.reportText);
        const paragraphs = this.buildReportDocxParagraphs(cleaned);
        doc = this.buildBeautifulReportDocument(title, paragraphs);
      }

      this.reportDownloadStatus = 'Packaging Word file...';
      await this.waitForUiPaint();
      const blob = await Packer.toBlob(doc);
      this.triggerDownload(blob, this.buildReportFileName('docx'));
      success = true;
      this.reportDownloadStatus = 'Word download ready.';
    } catch (error) {
      console.error('Report Word export failed', error);
      this.reportDownloadStatus = 'Word export failed. Please try again.';
      this.reportError = 'Could not prepare the Word document. Please try again.';
    } finally {
      setTimeout(() => {
        this.downloadingReportDocx = false;
        this.reportDownloadStatus = success ? '' : this.reportDownloadStatus;
      }, 500);
    }
  }

  private clearReportPdfCache(): void {
    this.reportPdfCache = null;
    this.reportPdfBuildPromise = null;
    this.reportPdfBuildKey = '';
  }

  private async getOrBuildReportPdf(showProgress: boolean): Promise<ReportPdfCacheEntry> {
    const input = this.buildReportPdfInput();

    if (this.reportPdfCache?.key === input.key) {
      return this.reportPdfCache;
    }

    if (this.reportPdfBuildPromise && this.reportPdfBuildKey === input.key) {
      if (showProgress) {
        this.reportDownloadStatus = 'Finishing prepared PDF...';
        await this.waitForUiPaint();
      }
      return this.reportPdfBuildPromise;
    }

    const promise = this.buildReportPdfEntry(input, showProgress)
      .then((entry) => {
        if (entry.key === this.buildReportPdfCacheKey()) {
          this.reportPdfCache = entry;
        }
        return entry;
      })
      .finally(() => {
        if (this.reportPdfBuildKey === input.key) {
          this.reportPdfBuildPromise = null;
          this.reportPdfBuildKey = '';
        }
      });

    this.reportPdfBuildPromise = promise;
    this.reportPdfBuildKey = input.key;
    return promise;
  }

  private buildReportPdfInput(): {
    key: string;
    filename: string;
    reportTypeId: string;
    text: string;
    title: string;
  } {
    const reportTypeId = this.getReportTypeForExport()?.id || 'report';
    const title = this.buildReportTitle();
    const filename = this.buildReportFileName('pdf');
    const text =
      reportTypeId === 'business-model-canvas'
        ? this.reportText
        : this.normalizeReportText(this.reportText);
    const key = this.hashReportPdfInput(
      [reportTypeId, title, filename, this.currentSolution?.title || '', this.reportText].join('\n')
    );

    return { key, filename, reportTypeId, text, title };
  }

  private buildReportPdfCacheKey(): string {
    return this.buildReportPdfInput().key;
  }

  private hashReportPdfInput(value: string): string {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `${value.length}-${(hash >>> 0).toString(16)}`;
  }

  private async buildReportPdfEntry(
    input: {
      key: string;
      filename: string;
      reportTypeId: string;
      text: string;
      title: string;
    },
    showProgress: boolean
  ): Promise<ReportPdfCacheEntry> {
    if (input.reportTypeId === 'policy-brief' && this.policyBrief) {
      const { buildPolicyBriefPdf } = await import('src/app/utils/policy-brief-export');
      return { key: input.key, filename: input.filename, blob: buildPolicyBriefPdf(this.policyBrief) };
    }
    const html =
      input.reportTypeId === 'business-model-canvas'
        ? this.buildStyledImpactBmcReportPrintHtml(input.text, input.title)
        : this.buildStyledReportPrintHtml(input.text, input.title);
    const blob = await this.renderPaginatedHtmlToPdfBlob(
      html,
      showProgress
        ? async (message) => {
            this.reportDownloadStatus = message;
            await this.waitForUiPaint();
          }
        : undefined
    );

    return {
      key: input.key,
      filename: input.filename,
      blob,
    };
  }

  private async waitForUiPaint(): Promise<void> {
    if (typeof window === 'undefined') {
      return;
    }

    await new Promise<void>((resolve) => {
      const raf = window.requestAnimationFrame || ((cb: FrameRequestCallback) => window.setTimeout(cb, 16));
      raf(() => raf(() => resolve()));
    });
  }

  private async yieldToBrowser(): Promise<void> {
    if (typeof window === 'undefined') {
      return;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  ngOnDestroy(): void {
    this.teamRosterRequestId++;
    this.teamPresenceTriggerCleanup?.();
    this.teamPresenceTriggerCleanup = undefined;
    this.teamDiscussionTriggerCleanup?.();
    this.teamDiscussionTriggerCleanup = undefined;
    this.teamPresenceDragCleanup?.();
    this.teamPresenceDragCleanup = undefined;
    this.langSub?.unsubscribe();
    this.aiFeedbackDocSub?.unsubscribe();
    this.reportDocSub?.unsubscribe();
    this.clearReportPdfCache();
    if (this.reportTimeoutHandle) {
      clearTimeout(this.reportTimeoutHandle);
      this.reportTimeoutHandle = undefined;
    }
    this.infographicDocSub?.unsubscribe();
    this.presentationRequestSub?.unsubscribe();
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

  private resetAiFeedbackState() {
    this.aiFeedbackError = '';
    this.aiFeedbackParsed = { scores: [], improvements: [] };
    this.aiFeedbackFormatted = '';
  }

  private resetReportState() {
    if (this.reportTimeoutHandle) {
      clearTimeout(this.reportTimeoutHandle);
      this.reportTimeoutHandle = undefined;
    }
    this.reportError = '';
    this.reportText = '';
    this.policyBrief = null;
    this.reportResultTypeId = '';
    this.reportFormatted = '';
    this.reportDownloadStatus = '';
    this.clearReportPdfCache();
  }

  private parseAiFeedback(raw: string): AiFeedbackDisplay {
    const result: AiFeedbackDisplay = { scores: [], improvements: [] };
    if (!raw) {
      return result;
    }

    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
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
        const [, details = ''] = line.split(/:/, 2);
        if (details.trim()) {
          const cleaned = this.stripMarkdown(details.trim());
          const [label, ...rest] = cleaned.split(/[-–]/);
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
        } else if (!result.readinessDetails) {
          result.readinessDetails = this.stripMarkdown(line);
        }
      }
    }

    return result;
  }

  private parseScoreLine(line: string): AiScoreCard | null {
    const match = line.match(/^([^:]+):\s*(\d{1,2})\/10\s*(.*)$/i);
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

  private linkifyEscapedText(escapedValue: string): string {
    return this.splitTextByUrls(escapedValue)
      .map((part) => {
        if (!part.url) {
          return part.text;
        }
        return `<a href="${part.url}" target="_blank" rel="noopener noreferrer">${part.text}</a>`;
      })
      .join('');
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

  private formatAiFeedback(value: string): string {
    if (!value) {
      return '';
    }

    // Process markdown tables first (before escaping HTML)
    let formatted = this.formatMarkdownTables(value);

    // Split by preserved table markers, escape non-table parts, then rejoin
    const tableMarker = '<!--TABLE_PRESERVED-->';
    const parts = formatted.split(tableMarker);
    formatted = parts.map((part, index) => {
      // Even indices are non-table content, odd indices are tables
      if (index % 2 === 0) {
        let escaped = this.escapeHtml(part);
        // Format headings (## and ###)
        escaped = escaped.replace(/^### (.+)$/gm, '<h4 class="text-base font-semibold text-slate-800 dark:text-slate-200 mt-4 mb-2">$1</h4>');
        escaped = escaped.replace(/^## (.+)$/gm, '<h3 class="text-lg font-bold text-slate-900 dark:text-slate-100 mt-6 mb-3 border-b border-slate-200 dark:border-slate-700 pb-2">$1</h3>');
        // Format bold and italic
        escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        escaped = escaped.replace(/\*(.*?)\*/g, '<em>$1</em>');
        // Format bullet points
        escaped = escaped.replace(/^- (.+)$/gm, '<li class="ml-4 list-disc text-slate-700 dark:text-slate-300">$1</li>');
        // Wrap consecutive list items in <ul>
        escaped = escaped.replace(/(<li[^>]*>.*?<\/li>\s*)+/gs, '<ul class="my-2 space-y-1">$&</ul>');
        escaped = this.linkifyEscapedText(escaped);
        // Format newlines
        escaped = escaped.replace(/\n/g, '<br>');
        // Clean up extra breaks after headings and lists
        escaped = escaped.replace(/<\/h[34]><br>/g, '</h3>').replace(/<\/h4><br>/g, '</h4>');
        escaped = escaped.replace(/<\/ul><br>/g, '</ul>');
        return escaped;
      }
      return part; // Return table HTML as-is
    }).join('');

    return formatted;
  }

  private formatMarkdownTables(value: string): string {
    // Match markdown tables and convert to HTML
    const tableRegex = /(\|.+\|[\r\n]+\|[-:\| ]+\|[\r\n]+(?:\|.+\|[\r\n]*)+)/g;

    return value.replace(tableRegex, (match) => {
      const lines = match.trim().split('\n').filter(line => line.trim());
      if (lines.length < 2) return match;

      const headerRow = lines[0];
      const separatorRow = lines[1];
      const dataRows = lines.slice(2);

      // Parse header
      const headers = headerRow.split('|').filter(cell => cell.trim()).map(cell => cell.trim());

      // Parse alignment from separator
      const alignments = separatorRow.split('|').filter(cell => cell.trim()).map(cell => {
        const trimmed = cell.trim();
        if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center';
        if (trimmed.endsWith(':')) return 'right';
        return 'left';
      });

      // Build HTML table
      let html = '<!--TABLE_PRESERVED--><div class="overflow-x-auto my-4"><table class="min-w-full border-collapse border border-slate-300 dark:border-slate-600 text-sm">';

      // Header
      html += '<thead class="bg-slate-100 dark:bg-slate-800"><tr>';
      headers.forEach((header, i) => {
        const align = alignments[i] || 'left';
        html += `<th class="border border-slate-300 dark:border-slate-600 px-3 py-2 text-${align} font-semibold text-slate-800 dark:text-slate-200">${this.escapeHtml(header)}</th>`;
      });
      html += '</tr></thead>';

      // Body
      html += '<tbody>';
      dataRows.forEach((row, rowIdx) => {
        const cells = row.split('|').filter(cell => cell.trim() !== '').map(cell => cell.trim());
        const bgClass = rowIdx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-800/50';
        html += `<tr class="${bgClass}">`;
        cells.forEach((cell, i) => {
          const align = alignments[i] || 'left';
          // Handle bold in table cells
          let cellContent = this.escapeHtml(cell);
          cellContent = cellContent.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
          html += `<td class="border border-slate-300 dark:border-slate-600 px-3 py-2 text-${align} text-slate-700 dark:text-slate-300">${cellContent}</td>`;
        });
        html += '</tr>';
      });
      html += '</tbody></table></div><!--TABLE_PRESERVED-->';

      return html;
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
    const instruction = (this.reportInstruction || reportType?.instruction || '').trim();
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
    const evaluatorName = this.selectedAiEvaluator?.name
      ? `Evaluator Persona: ${this.selectedAiEvaluator.name}`
      : '';
    const personaLine = evaluatorName ? `${evaluatorName}\n` : '';
    return `${intro}\n\n${reportTitle}\n${personaLine}Instruction: ${instruction}\n\nSOURCE (Current Draft):\n${reportSource}`;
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
    this.currentDraftHtml = this.buildCurrentDraftHtml();
  }

  private buildCurrentDraftHtml(): string {
    const draftHtml = this.currentSolution?.strategyReview || '';
    if (draftHtml) {
      return draftHtml;
    }
    const fallbackText = this.extractStatusResponses();
    return this.textToHtml(fallbackText);
  }

  private buildCompleteWorkHtml(): string {
    const sections: string[] = [];
    const description = this.currentSolution?.description || '';
    if (description) {
      const descriptionHtml = /<[^>]+>/.test(description)
        ? description
        : this.textToHtml(description);
      sections.push(
        '<h1>Solution Overview</h1>',
        descriptionHtml
      );
    }

    sections.push('<h1>Steps 1–4 Source Material</h1>');
    this.questionsTitles.slice(0, 4).forEach((questionKeys, stepIndex) => {
      const stepAnswers = questionKeys
        .map((key, questionIndex) => {
          const answer = String(this.currentSolution?.status?.[key] || '');
          if (!this.hasMeaningfulStepAnswer(answer)) {
            return '';
          }
          const prompt = this.AllQuestions[stepIndex]?.[questionIndex] || key;
          return [
            `<h3>${this.escapeHtml(`Question ${questionIndex + 1}`)}</h3>`,
            `<p><strong>Prompt:</strong> ${this.escapeHtml(
              this.normalizeWhitespace(prompt)
            )}</p>`,
            answer,
          ].join('\n');
        })
        .filter(Boolean);

      if (!stepAnswers.length) {
        return;
      }
      const stepTitle =
        this.getStepDisplayTitle(this.steps[stepIndex]) ||
        `Step ${stepIndex + 1}`;
      sections.push(
        `<h2>${this.escapeHtml(
          `Step ${stepIndex + 1}: ${stepTitle}`
        )}</h2>`,
        ...stepAnswers
      );
    });

    sections.push('<h1>Strategy Review</h1>');
    sections.push(
      this.currentSolution?.strategyReview ||
        '<p>No Strategy Review has been saved yet.</p>'
    );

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

  private buildReportTitle(): string {
    const projectTitle = (this.currentSolution?.title || '').trim();
    const reportTitle = this.getReportTypeForExport()?.title?.trim() || 'Report';
    if (projectTitle && projectTitle.toLowerCase() !== reportTitle.toLowerCase()) {
      return `${projectTitle} — ${reportTitle}`;
    }
    return projectTitle || reportTitle;
  }

  private async downloadTextPdf(text: string, title: string, filename: string): Promise<void> {
    const { default: jsPDF } = await import('jspdf');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginLeft = 22;
    const marginRight = 22;
    const contentWidth = pageWidth - marginLeft - marginRight;
    let yPos = 22;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text(title, marginLeft, yPos);
    yPos += 10;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);

    const lines = pdf.splitTextToSize(text, contentWidth);
    for (const line of lines) {
      if (yPos + 6 > pageHeight - 22) {
        pdf.addPage();
        yPos = 22;
      }
      pdf.text(line, marginLeft, yPos);
      yPos += 6;
    }

    this.addPdfFooter(pdf);
    pdf.save(filename);
  }

  private async downloadReportPdfStyled(text: string, title: string, filename: string): Promise<void> {
    const html = this.getReportTypeForExport()?.id === 'business-model-canvas'
      ? this.buildStyledImpactBmcReportPrintHtml(text, title)
      : this.buildStyledReportPrintHtml(text, title);
    await this.renderPaginatedHtmlToPdf(html, filename);
  }

  private buildStyledReportPrintHtml(text: string, title: string): string {
    return this.buildReportPrintShell(title, this.buildReportBodyHtml(text));
  }

  private buildStyledImpactBmcReportPrintHtml(text: string, title: string): string {
    const parsed = this.parseImpactBmcReport(text);
    const bodyHtml = `
      <h2>Executive Overview</h2>
      <p>${this.escapeHtml(parsed.executiveOverview || 'Not detailed in the current report.')}</p>
      <section class="draft-callout">
        <strong>Your Venture</strong>
        <p>${this.escapeHtml(parsed.yourVenture || 'Not detailed in the current report.')}</p>
      </section>
      <h2>Impact Business Model Canvas</h2>
      ${this.buildImpactBmcTableHtml(parsed.table)}
    `;
    return this.buildReportPrintShell(title, bodyHtml);
  }

  private buildReportPrintShell(title: string, bodyHtml: string): string {
    const reportType = this.escapeHtml(this.getReportTypeForExport()?.title || 'Report');
    const solutionTitle = this.escapeHtml(this.currentSolution?.title || 'Untitled Solution');
    const peopleMeta = this.getReportPeopleMetadata();
    const peopleLabel = this.escapeHtml(peopleMeta.label);
    const peopleValue = this.escapeHtml(peopleMeta.value);
    const generated = this.escapeHtml(
      new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
    const context = this.escapeHtml(
      this.clampText(
        this.getReportTypeForExport()?.summary ||
          this.reportInstruction ||
          'Generated from the current Step 5 draft and formatted for review, sharing, and follow-up action.',
        520
      )
    );

    return `
      <style>
        .draft-pdf-document {
          width: 816px;
          background: #f8fafc;
          font-family: Arial, Helvetica, sans-serif;
        }
        .draft-page {
          position: relative;
          box-sizing: border-box;
          width: 816px;
          height: 1056px;
          padding: 72px;
          background: #ffffff;
          color: #444441;
          font-family: Arial, Helvetica, sans-serif;
          line-height: 1.55;
          overflow: hidden;
        }
        .draft-page * { box-sizing: border-box; }
        .draft-page-body {
          height: 872px;
          overflow: hidden;
        }
        .draft-cover-page .draft-page-body {
          padding-top: 68px;
        }
        .draft-content-source {
          position: absolute;
          left: -99999px;
          top: 0;
          width: 672px;
          visibility: hidden;
          pointer-events: none;
          font-family: Arial, Helvetica, sans-serif;
          line-height: 1.55;
        }
        .draft-kicker {
          margin: 0 0 16px;
          text-align: left;
          color: #1f6b4c;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }
        .draft-title {
          margin: 0 0 12px;
          max-width: 670px;
          text-align: left;
          color: #1f6b4c;
          font-size: 40px;
          line-height: 1.12;
          font-weight: 800;
        }
        .draft-subtitle {
          margin: 0 0 26px;
          color: #163d2e;
          font-size: 18px;
          line-height: 1.3;
        }
        .draft-rule {
          width: 100%;
          height: 7px;
          margin: 0 0 32px;
          background: #1f6b4c;
        }
        .draft-meta {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 0;
          margin: 0 0 28px;
          border: 1px solid #d8dee4;
        }
        .draft-meta-two {
          grid-template-columns: repeat(2, 1fr);
        }
        .draft-meta div {
          min-height: 86px;
          padding: 14px 12px;
          border-right: 1px solid #d8dee4;
          background: #f8fafc;
          text-align: center;
        }
        .draft-meta div:nth-child(2) { background: #e6f1fb; }
        .draft-meta div:last-child { border-right: 0; }
        .draft-meta span {
          display: block;
          margin-bottom: 7px;
          color: #64748b;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .draft-meta strong {
          display: block;
          color: #111827;
          font-size: 13px;
          line-height: 1.35;
        }
        .draft-callout {
          margin: 0 0 24px;
          padding: 16px 20px;
          border-left: 8px solid #1d9e75;
          background: #e1f5ee;
          color: #085041;
        }
        .draft-callout strong {
          display: block;
          margin-bottom: 7px;
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .draft-callout p {
          margin: 0;
          font-size: 14px;
          line-height: 1.55;
        }
        .draft-section-label {
          margin: 0 0 8px;
          color: #0f766e;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
        }
        .draft-content h1 {
          margin: 0 0 18px;
          color: #111827;
          font-size: 28px;
          line-height: 1.18;
        }
        .draft-content h2 {
          margin: 30px 0 12px;
          padding-bottom: 7px;
          border-bottom: 2px solid #cfe0d8;
          color: #1f6b4c;
          font-size: 21px;
          line-height: 1.25;
        }
        .draft-content h3,
        .draft-content h4,
        .draft-content h5,
        .draft-content h6 {
          margin: 24px 0 10px;
          color: #185fa5;
          font-size: 16px;
          line-height: 1.3;
        }
        .draft-content p,
        .draft-content li {
          color: #444441;
          font-size: 14px;
          line-height: 1.58;
        }
        .draft-content a {
          color: #0f766e;
          text-decoration: underline;
          overflow-wrap: anywhere;
        }
        .draft-content p { margin: 0 0 13px; }
        .draft-content ul,
        .draft-content ol {
          margin: 8px 0 18px 22px;
          padding: 0;
        }
        .draft-content li { margin: 0 0 7px; padding-left: 4px; }
        .report-indexed {
          padding-left: 24px;
          text-indent: -24px;
        }
        .report-indexed strong {
          color: #0f766e;
        }
        .draft-content table {
          width: 100%;
          margin: 22px 0;
          border-collapse: collapse;
          table-layout: fixed;
          font-size: 12px;
        }
        .draft-content th {
          padding: 11px 12px;
          border: 1px solid #cbd5e1;
          background: #0f766e;
          color: #ffffff;
          text-align: left;
        }
        .draft-content td {
          padding: 11px 12px;
          border: 1px solid #cbd5e1;
          color: #334155;
          vertical-align: top;
        }
        .draft-content tr:nth-child(even) td { background: #f8fafc; }
        .report-bmc-table td strong {
          display: block;
          margin-bottom: 6px;
          color: #0f766e;
          font-size: 10px;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }
        .report-bmc-table td p {
          margin: 0;
          font-size: 11px;
          line-height: 1.45;
        }
        .draft-page-footer {
          position: absolute;
          left: 72px;
          right: 72px;
          bottom: 42px;
          display: flex;
          justify-content: space-between;
          gap: 24px;
          padding-top: 12px;
          border-top: 1px solid #d8dee4;
          color: #6b7280;
          font-size: 11px;
        }
      </style>
      <article class="draft-pdf-document">
        <section class="draft-page draft-cover-page">
          <div class="draft-page-body">
            <p class="draft-kicker">NEWWORLD GAME REPORT</p>
            <h1 class="draft-title">${this.escapeHtml(title)}</h1>
            <p class="draft-subtitle">${reportType}</p>
            <div class="draft-rule"></div>
            <section class="draft-meta">
              <div><span>Solution</span><strong>${solutionTitle}</strong></div>
              <div><span>Generated</span><strong>${generated}</strong></div>
              <div><span>${peopleLabel}</span><strong>${peopleValue}</strong></div>
            </section>
            <section class="draft-callout">
              <strong>Report Context</strong>
              <p>${context}</p>
            </section>
            <section class="draft-meta draft-meta-two">
              <div><span>Source</span><strong>Current draft</strong></div>
              <div><span>Format</span><strong>PDF and Word export</strong></div>
            </section>
          </div>
          <footer class="draft-page-footer">
            <span>Global Solutions Lab | Developing solutions for global and local problems.</span>
            <span class="draft-page-number"></span>
          </footer>
        </section>
        <div class="draft-pages"></div>
        <section class="draft-content-source draft-content">
          <p class="draft-section-label">Generated Report</p>
          <h1>${reportType}</h1>
          ${bodyHtml}
        </section>
      </article>
    `;
  }

  private buildReportBodyHtml(text: string): string {
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    let html = '';
    let listMode: 'ul' | 'ol' | null = null;

    const closeList = () => {
      if (listMode) {
        html += `</${listMode}>`;
        listMode = null;
      }
    };

    for (const line of lines) {
      if (!line) {
        closeList();
        continue;
      }

      if (this.isReportHeading(line)) {
        closeList();
        html += `<h2>${this.escapeHtml(line.replace(/:\s*$/, ''))}</h2>`;
        continue;
      }

      if (line.startsWith('•') || line.startsWith('  •')) {
        const bulletText = line.replace(/^\s*•\s*/, '');
        if (listMode !== 'ul') {
          closeList();
          html += '<ul>';
          listMode = 'ul';
        }
        html += `<li>${this.linkifyEscapedText(this.escapeHtml(bulletText))}</li>`;
        continue;
      }

      const numberedMatch = line.match(/^(\d+\.|[A-H]\.)\s+(.+)/);
      if (numberedMatch) {
        const label = numberedMatch[1];
        const rest = numberedMatch[2];
        if (/^\d+\.$/.test(label)) {
          if (listMode !== 'ol') {
            closeList();
            html += '<ol>';
            listMode = 'ol';
          }
          html += `<li>${this.linkifyEscapedText(this.escapeHtml(rest))}</li>`;
        } else {
          closeList();
          html += `<p class="report-indexed"><strong>${this.escapeHtml(label)}</strong> ${this.linkifyEscapedText(this.escapeHtml(rest))}</p>`;
        }
        continue;
      }

      closeList();
      html += `<p>${this.linkifyEscapedText(this.escapeHtml(line))}</p>`;
    }

    closeList();
    return html || '<p>No report content is available yet.</p>';
  }

  private buildImpactBmcTableHtml(data: ImpactBmcTableData): string {
    const cell = (label: string, value: string, attrs = '') => `
      <td ${attrs}>
        <strong>${this.escapeHtml(label)}</strong>
        <p>${this.escapeHtml(value || 'Not detailed in the current report.')}</p>
      </td>
    `;

    return `
      <table class="report-bmc-table">
        <tbody>
          <tr>${cell('Problem Statement', data.problemStatement, 'colspan="5"')}</tr>
          <tr>${cell('Mission Statement', data.missionStatement, 'colspan="5"')}</tr>
          <tr>
            ${cell('Key Partners', data.keyPartners)}
            ${cell('Key Activities', data.keyActivities)}
            ${cell('Value Proposition', data.valueProposition)}
            ${cell('Stakeholder Relationships', data.stakeholderRelationships)}
            ${cell('Stakeholder Segments', data.stakeholderSegments)}
          </tr>
          <tr>
            ${cell('Key Resources', data.keyResources, 'colspan="2"')}
            ${cell('Channels', data.channels, 'colspan="3"')}
          </tr>
          <tr>
            ${cell('Cost Structure', data.costStructure, 'colspan="3"')}
            ${cell('Revenue Streams', data.revenueStreams, 'colspan="2"')}
          </tr>
          <tr>${cell('Intended Impact', data.intendedImpact, 'colspan="5"')}</tr>
        </tbody>
      </table>
    `;
  }

  private buildReportDocxParagraphs(text: string): Array<Paragraph | Table> {
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    const blocks: DraftDocxBlock[] = [];
    const isImpactBmcReport = this.getReportTypeForExport()?.id === 'business-model-canvas';
    let bmcTableInserted = false;
    let skipBmcBody = false;

    for (const line of lines) {
      if (!line) {
        continue;
      }

      if (this.isReportHeading(line)) {
        const headingText = line.replace(/:\s*$/, '');

        blocks.push(this.draftHeading(headingText, 2));

        if (isImpactBmcReport && /business model canvas/i.test(headingText)) {
          blocks.push(this.buildImpactBmcTable());
          bmcTableInserted = true;
          skipBmcBody = true;
          continue;
        }

        skipBmcBody = false;
        continue;
      }

      if (skipBmcBody) {
        continue;
      }

      if (line.startsWith('•') || line.startsWith('  •')) {
        const bulletText = line.replace(/^\s*•\s*/, '');
        blocks.push(this.draftListParagraph(bulletText));
        continue;
      }

      const numberedMatch = line.match(/^(\d+\.|[A-H]\.)\s+(.+)/);
      if (numberedMatch) {
        if (/^\d+\.$/.test(numberedMatch[1])) {
          blocks.push(this.draftListParagraph(numberedMatch[2], true));
        } else {
          blocks.push(
            new this.docx!.Paragraph({
              spacing: { before: 40, after: 90, line: 300 },
              indent: { left: 360 },
              children: [
                new this.docx!.TextRun({
                  text: `${numberedMatch[1]}  `,
                  font: 'Arial',
                  size: 21,
                  bold: true,
                  color: '0F766E',
                }),
                ...this.buildDocxLinkedRuns(numberedMatch[2], {
                  font: 'Arial',
                  size: 21,
                  color: '444441',
                }),
              ],
            })
          );
        }
        continue;
      }

      blocks.push(this.draftBodyParagraph(line));
    }

    if (isImpactBmcReport && !bmcTableInserted) {
      blocks.push(this.draftHeading('Impact Business Model Canvas', 2));
      blocks.push(this.buildImpactBmcTable());
    }

    return blocks;
  }

  private parseImpactBmcReport(text: string): {
    executiveOverview: string;
    yourVenture: string;
    table: ImpactBmcTableData;
  } {
    const sanitizedText = text
      .replace(/<br\s*\/?>\s*-\s*/gi, '\n- ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\s*br\s*/gi, '\n');
    const normalized = (value: string) =>
      value
        .trim()
        .toLowerCase()
        .replace(/[:\s]+$/g, '');

    const result = {
      executiveOverview: '',
      yourVenture: '',
      problemStatement: '',
      missionStatement: '',
      keyPartners: '',
      keyActivities: '',
      valueProposition: '',
      stakeholderRelationships: '',
      stakeholderSegments: '',
      keyResources: '',
      channels: '',
      costStructure: '',
      revenueStreams: '',
      intendedImpact: '',
    };
    const labelMap: Record<string, keyof typeof result> = {
      'executive overview': 'executiveOverview',
      'your venture': 'yourVenture',
      'problem statement': 'problemStatement',
      'mission statement': 'missionStatement',
      'key partners': 'keyPartners',
      'key activities': 'keyActivities',
      'value proposition': 'valueProposition',
      'stakeholder relationships': 'stakeholderRelationships',
      'stakeholder segments': 'stakeholderSegments',
      'key resources': 'keyResources',
      channels: 'channels',
      'cost structure': 'costStructure',
      'revenue streams': 'revenueStreams',
      'intended impact': 'intendedImpact',
    };

    const lines = sanitizedText.split(/\r?\n/);
    let currentKey: keyof typeof result | null = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (currentKey && result[currentKey]) {
          result[currentKey] += '\n';
        }
        continue;
      }

      const inlineMatch = line.match(/^([^:]+):\s*(.*)$/);
      if (inlineMatch) {
        const label = normalized(inlineMatch[1]);
        const mappedKey = labelMap[label];
        if (mappedKey) {
          currentKey = mappedKey;
          const remainder = inlineMatch[2]?.trim();
          if (remainder) {
            result[currentKey] = remainder;
          }
          continue;
        }
      }

      const maybeLabel = normalized(line);
      const mappedKey = labelMap[maybeLabel];
      if (mappedKey) {
        currentKey = mappedKey;
        continue;
      }

      if (currentKey) {
        result[currentKey] = result[currentKey]
          ? `${result[currentKey]}\n${line}`
          : line;
      }
    }

    const cleaned = (value: string) => value.trim();
    return {
      executiveOverview: cleaned(result.executiveOverview),
      yourVenture: cleaned(result.yourVenture),
      table: {
        problemStatement: cleaned(result.problemStatement),
        missionStatement: cleaned(result.missionStatement),
        keyPartners: cleaned(result.keyPartners),
        keyActivities: cleaned(result.keyActivities),
        valueProposition: cleaned(result.valueProposition),
        stakeholderRelationships: cleaned(result.stakeholderRelationships),
        stakeholderSegments: cleaned(result.stakeholderSegments),
        keyResources: cleaned(result.keyResources),
        channels: cleaned(result.channels),
        costStructure: cleaned(result.costStructure),
        revenueStreams: cleaned(result.revenueStreams),
        intendedImpact: cleaned(result.intendedImpact),
      },
    };
  }

  private buildImpactBmcDocxBlocks(parsed: {
    executiveOverview: string;
    yourVenture: string;
    table: ImpactBmcTableData;
  }): Array<Paragraph | Table> {
    const blocks: Array<Paragraph | Table> = [];

    blocks.push(this.draftHeading('Executive Overview', 2));
    blocks.push(
      parsed.executiveOverview
        ? this.draftBodyParagraph(parsed.executiveOverview)
        : this.draftBodyParagraph('Not detailed in the current report.', { italic: true, color: '6B7280' })
    );

    blocks.push(
      this.draftCallout(
        'Your Venture',
        parsed.yourVenture || 'Not detailed in the current report.',
        'E1F5EE',
        '1D9E75',
        '085041'
      )
    );

    blocks.push(this.draftHeading('Impact Business Model Canvas', 2));
    blocks.push(this.buildImpactBmcTable(parsed.table));
    return blocks;
  }

  private async downloadImpactBmcPdf(text: string, filename: string): Promise<void> {
    const { default: jsPDF } = await import('jspdf');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginLeft = 22;
    const marginRight = 22;
    const contentWidth = pageWidth - marginLeft - marginRight;
    let yPos = 22;

    const parsed = this.parseImpactBmcReport(text);

    const setHeading = (size: number) => {
      pdf.setFont('times', 'bold');
      pdf.setFontSize(size);
    };
    const setBody = (size = 11) => {
      pdf.setFont('times', 'normal');
      pdf.setFontSize(size);
    };
    const addPageIfNeeded = (heightNeeded: number) => {
      if (yPos + heightNeeded > pageHeight - 22) {
        pdf.addPage();
        yPos = 22;
      }
    };

    setHeading(18);
    const title = this.buildReportTitle();
    const titleWrapped = pdf.splitTextToSize(title, contentWidth);
    pdf.text(titleWrapped, marginLeft, yPos);
    yPos += titleWrapped.length * 7 + 4;
    pdf.setLineWidth(0.3);
    pdf.line(marginLeft, yPos, marginLeft + contentWidth, yPos);
    yPos += 6;

    setHeading(13);
    pdf.text('Executive Overview', marginLeft, yPos);
    yPos += 7;

    setBody(11);
    if (parsed.executiveOverview) {
      const wrapped = pdf.splitTextToSize(parsed.executiveOverview, contentWidth);
      for (const segment of wrapped) {
        addPageIfNeeded(6);
        pdf.text(segment, marginLeft, yPos);
        yPos += 6;
      }
    }
    yPos += 4;

    if (parsed.yourVenture) {
      addPageIfNeeded(6);
      pdf.setFont('times', 'bold');
      pdf.text('Your Venture:', marginLeft, yPos);
      pdf.setFont('times', 'normal');
      const labelWidth = pdf.getTextWidth('Your Venture: ') + 2;
      const wrapped = pdf.splitTextToSize(parsed.yourVenture, contentWidth - labelWidth);
      pdf.text(wrapped[0] || '', marginLeft + labelWidth, yPos);
      yPos += 6;
      for (let i = 1; i < wrapped.length; i += 1) {
        addPageIfNeeded(6);
        pdf.text(wrapped[i], marginLeft, yPos);
        yPos += 6;
      }
    } else {
      yPos = this.drawPdfFillLine(pdf, marginLeft, marginRight, yPos, 'Your Venture:');
    }

    yPos += 2;
    yPos = this.drawImpactBmcTablePdf(pdf, marginLeft, contentWidth, yPos, parsed.table);

    this.addPdfFooter(pdf);
    pdf.save(filename);
  }

  private buildReportFooter(): Footer {
    return new this.docx!.Footer({
      children: [
        new this.docx!.Paragraph({
          border: {
            top: { style: this.docx!.BorderStyle.SINGLE, size: 2, color: 'BEBEBE' },
          },
          children: [
            new this.docx!.TextRun({ text: 'Global Solutions Lab  \u00B7  ', size: 15, color: '999999', font: 'Calibri' }),
            new this.docx!.ExternalHyperlink({
              link: 'https://newworld-game.org/',
              children: [
                new this.docx!.TextRun({
                  text: 'Global Solutions Lab',
                  size: 15,
                  color: '787878',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
          spacing: { before: 100 },
        }),
      ],
    });
  }

  private addPdfFooter(pdf: jsPDF): void {
    const totalPages = pdf.getNumberOfPages();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginLeft = 25;
    const marginRight = 25;
    const y = pageHeight - 12;

    for (let page = 1; page <= totalPages; page += 1) {
      pdf.setPage(page);

      pdf.setDrawColor(190, 190, 190);
      pdf.setLineWidth(0.2);
      pdf.line(marginLeft, y - 5, pageWidth - marginRight, y - 5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(150, 150, 150);

      if (typeof (pdf as any).textWithLink === 'function') {
        const prefix = 'Global Solutions Lab  \u00B7  ';
        pdf.text(prefix, marginLeft, y);
        const prefixWidth = pdf.getTextWidth(prefix);
        pdf.setTextColor(120, 120, 120);
        (pdf as any).textWithLink('Global Solutions Lab', marginLeft + prefixWidth, y, {
          url: 'https://newworld-game.org/',
        });
      } else {
        pdf.text('Global Solutions Lab  \u00B7  Developing solutions for global and local problems.', marginLeft, y);
      }

      pdf.setTextColor(150, 150, 150);
      const pageText = `${page} of ${totalPages}`;
      const pageTextWidth = pdf.getTextWidth(pageText);
      pdf.text(pageText, pageWidth - marginRight - pageTextWidth, y);

      pdf.setTextColor(0, 0, 0);
    }
  }

  private drawPdfFillLine(
    pdf: jsPDF,
    marginLeft: number,
    marginRight: number,
    yPos: number,
    label: string
  ): number {
    pdf.setFont('times', 'bold');
    pdf.setFontSize(11);
    pdf.text(label, marginLeft, yPos);

    const labelWidth = pdf.getTextWidth(label) + 2;
    const lineStart = marginLeft + labelWidth;
    const lineEnd = pdf.internal.pageSize.getWidth() - marginRight;
    pdf.setLineWidth(0.2);
    pdf.line(lineStart, yPos + 1, lineEnd, yPos + 1);

    pdf.setFont('times', 'normal');
    pdf.setFontSize(11);
    return yPos + 6;
  }

  private drawImpactBmcTablePdf(
    pdf: jsPDF,
    marginLeft: number,
    contentWidth: number,
    startY: number,
    data?: ImpactBmcTableData
  ): number {
    const pageHeight = pdf.internal.pageSize.getHeight();
    const colWidth = contentWidth / 5;
    const rowHeights = {
      problem: 14,
      mission: 14,
      top: 34,
      middle: 26,
      cost: 18,
      impact: 14,
    };
    const shadedColor = [217, 217, 217];
    const borderWidth = 0.3;

    const drawCell = (
      x: number,
      y: number,
      width: number,
      height: number,
      label: string,
      content = '',
      shaded = false
    ) => {
      if (shaded) {
        pdf.setFillColor(shadedColor[0], shadedColor[1], shadedColor[2]);
        pdf.rect(x, y, width, height, 'F');
      }
      pdf.setLineWidth(borderWidth);
      pdf.rect(x, y, width, height);
      pdf.setFont('times', 'bold');
      pdf.setFontSize(10);
      pdf.text(label, x + 2, y + 4);
      pdf.setFont('times', 'normal');
      pdf.setFontSize(9);
      if (content) {
        const textX = x + 2;
        const textY = y + 8;
        const textWidth = width - 4;
        const textHeight = height - 10;
        const wrapped = pdf.splitTextToSize(content, textWidth);
        let lineY = textY;
        for (const segment of wrapped) {
          if (lineY > y + textHeight) {
            break;
          }
          pdf.text(segment, textX, lineY);
          lineY += 4;
        }
      }
    };

    const totalHeight =
      rowHeights.problem +
      rowHeights.mission +
      rowHeights.top +
      rowHeights.middle +
      rowHeights.cost +
      rowHeights.impact +
      4;

    let y = startY;
    if (y + totalHeight > pageHeight - 22) {
      pdf.addPage();
      y = 22;
    }

    drawCell(marginLeft, y, contentWidth, rowHeights.problem, 'Problem Statement', data?.problemStatement || '', true);
    y += rowHeights.problem;

    drawCell(marginLeft, y, contentWidth, rowHeights.mission, 'Mission Statement', data?.missionStatement || '', true);
    y += rowHeights.mission;

    const x0 = marginLeft;
    const x1 = marginLeft + colWidth;
    const x2 = marginLeft + colWidth * 2;
    const x3 = marginLeft + colWidth * 3;
    const x4 = marginLeft + colWidth * 4;

    drawCell(x0, y, colWidth, rowHeights.top + rowHeights.middle, 'Key Partners', data?.keyPartners || '');
    drawCell(x1, y, colWidth, rowHeights.top, 'Key Activities', data?.keyActivities || '');
    drawCell(x2, y, colWidth, rowHeights.top + rowHeights.middle, 'Value Proposition', data?.valueProposition || '');
    drawCell(x3, y, colWidth, rowHeights.top, 'Stakeholder Relationships', data?.stakeholderRelationships || '');
    drawCell(x4, y, colWidth, rowHeights.top + rowHeights.middle, 'Stakeholder Segments', data?.stakeholderSegments || '');

    drawCell(x1, y + rowHeights.top, colWidth, rowHeights.middle, 'Key Resources', data?.keyResources || '');
    drawCell(x3, y + rowHeights.top, colWidth, rowHeights.middle, 'Channels', data?.channels || '');
    y += rowHeights.top + rowHeights.middle;

    drawCell(x0, y, colWidth * 3, rowHeights.cost, 'Cost Structure', data?.costStructure || '');
    drawCell(x3, y, colWidth * 2, rowHeights.cost, 'Revenue Streams', data?.revenueStreams || '');
    y += rowHeights.cost;

    drawCell(x0, y, contentWidth, rowHeights.impact, 'Intended Impact', data?.intendedImpact || '', true);
    y += rowHeights.impact;

    return y + 4;
  }

  private buildImpactBmcTable(data?: ImpactBmcTableData): Table {
    const totalWidth = 9360;
    const columnWidths = this.equalColumnWidths(totalWidth, 5);
    const border = {
      style: this.docx!.BorderStyle.SINGLE,
      size: 1,
      color: 'CBD5E1',
    };

    const makeCell = (
      label: string,
      content?: string,
      options?: { shaded?: boolean; columnSpan?: number; rowSpan?: number; lines?: number }
    ) => {
      const columnSpan = options?.columnSpan || 1;
      return new this.docx!.TableCell({
        columnSpan: options?.columnSpan,
        rowSpan: options?.rowSpan,
        width: { size: columnWidths.slice(0, columnSpan).reduce((sum, width) => sum + width, 0), type: this.docx!.WidthType.DXA },
        shading: { type: this.docx!.ShadingType.CLEAR, fill: options?.shaded ? 'E1F5EE' : 'FFFFFF' },
        borders: { top: border, bottom: border, left: border, right: border },
        verticalAlign: this.docx!.VerticalAlign.TOP,
        margins: { top: 130, bottom: 130, left: 140, right: 140 },
        children: [
          new this.docx!.Paragraph({
            spacing: { after: 70 },
            children: [
              new this.docx!.TextRun({
                text: label.toUpperCase(),
                bold: true,
                font: 'Arial',
                size: 16,
                color: options?.shaded ? '085041' : '0F766E',
                allCaps: true,
              }),
            ],
          }),
          ...(content
            ? content
                .split(/\r?\n/)
                .filter((line) => line.trim())
                .map((line) =>
                  new this.docx!.Paragraph({
                    spacing: { after: 60, line: 250 },
                    children: [new this.docx!.TextRun({ text: line.trim(), font: 'Arial', size: 18, color: '334155' })],
                  })
                )
            : Array.from({ length: options?.lines ?? 2 }).map(
                () => new this.docx!.Paragraph({ children: [new this.docx!.TextRun({ text: '', font: 'Arial', size: 18 })] })
              )),
        ],
      });
    };

    return new this.docx!.Table({
      width: { size: totalWidth, type: this.docx!.WidthType.DXA },
      columnWidths,
      rows: [
        new this.docx!.TableRow({
          children: [
            makeCell('Problem Statement', data?.problemStatement, { shaded: true, columnSpan: 5, lines: 2 }),
          ],
        }),
        new this.docx!.TableRow({
          children: [
            makeCell('Mission Statement', data?.missionStatement, { shaded: true, columnSpan: 5, lines: 2 }),
          ],
        }),
        new this.docx!.TableRow({
          children: [
            makeCell('Key Partners', data?.keyPartners, { rowSpan: 2, lines: 5 }),
            makeCell('Key Activities', data?.keyActivities, { lines: 4 }),
            makeCell('Value Proposition', data?.valueProposition, { rowSpan: 2, lines: 6 }),
            makeCell('Stakeholder Relationships', data?.stakeholderRelationships, { lines: 4 }),
            makeCell('Stakeholder Segments', data?.stakeholderSegments, { rowSpan: 2, lines: 6 }),
          ],
        }),
        new this.docx!.TableRow({
          children: [
            makeCell('Key Resources', data?.keyResources, { lines: 4 }),
            makeCell('Channels', data?.channels, { lines: 4 }),
          ],
        }),
        new this.docx!.TableRow({
          children: [
            makeCell('Cost Structure', data?.costStructure, { columnSpan: 3, lines: 4 }),
            makeCell('Revenue Streams', data?.revenueStreams, { columnSpan: 2, lines: 4 }),
          ],
        }),
        new this.docx!.TableRow({
          children: [
            makeCell('Intended Impact', data?.intendedImpact, { shaded: true, columnSpan: 5, lines: 3 }),
          ],
        }),
      ],
    });
  }

  private isReportHeading(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed) {
      return false;
    }
    if (trimmed.length <= 3) {
      return false;
    }
    if (trimmed.endsWith(':')) {
      return true;
    }
    const upper = trimmed.toUpperCase();
    const hasLetters = /[A-Z]/.test(upper);
    return hasLetters && trimmed.length <= 60 && trimmed === upper;
  }

  private isReportSeparatorLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed) {
      return false;
    }
    if (/^[-_\u2014\u2013]{20,}$/.test(trimmed)) {
      return true;
    }
    return /^\|?\s*[:\-\| ]{6,}\s*\|?$/.test(trimmed);
  }

  private sanitizeGeneratedReportText(value: string): string {
    if (!value) {
      return '';
    }

    return value
      .split(/\r?\n/)
      .filter((line) => !this.isReportSeparatorLine(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private normalizeReportText(value: string): string {
    if (!value) {
      return '';
    }

    let cleaned = this.sanitizeGeneratedReportText(value);

    // Normalize HTML line breaks that sometimes appear in AI output
    cleaned = cleaned.replace(/<br\s*\/?>\s*-\s*/gi, '\n- ');
    cleaned = cleaned.replace(/<br\s*\/?>/gi, '\n');
    cleaned = cleaned.replace(/<\s*br\s*/gi, '\n');

    // Convert markdown headings to plain text with emphasis
    cleaned = cleaned.replace(/^### (.+)$/gm, '\n$1\n');
    cleaned = cleaned.replace(/^## (.+)$/gm, '\n$1:\n');

    // Convert markdown tables to readable text format
    cleaned = this.convertMarkdownTableToText(cleaned);

    cleaned = this.sanitizeGeneratedReportText(cleaned);

    // Convert bullet points to clean format
    cleaned = cleaned.replace(/^\s*[-*]\s+(.+)$/gm, '  • $1');

    // Remove remaining markdown formatting
    cleaned = cleaned.replace(/\*\*(.*?)\*\*/g, '$1');
    cleaned = cleaned.replace(/\*(.*?)\*/g, '$1');
    cleaned = cleaned.replace(/[_`>]+/g, '');
    cleaned = cleaned.replace(/\r\n/g, '\n');
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

    return cleaned.trim();
  }

  private convertMarkdownTableToText(value: string): string {
    // Match markdown tables
    const tableRegex = /(\|.+\|[\r\n]+\|[-:\| ]+\|[\r\n]+(?:\|.+\|[\r\n]*)+)/g;

    return value.replace(tableRegex, (match) => {
      const lines = match.trim().split('\n').filter(line => line.trim());
      if (lines.length < 2) return match;

      const headerRow = lines[0];
      const dataRows = lines.slice(2);

      // Parse header
      const headers = headerRow.split('|').filter(cell => cell.trim()).map(cell => cell.trim());

      // Build text representation
      let text = '\n';

      // Add data rows
      dataRows.forEach((row) => {
        const cells = row.split('|').filter(cell => cell.trim() !== '').map(cell => cell.trim());
        cells.forEach((cell, i) => {
          if (headers[i] && cell) {
            text += `  ${headers[i]}: ${cell}\n`;
          }
        });
        text += '\n';
      });

      return text;
    });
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
    URL.revokeObjectURL(url);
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

  private async downloadCurrentDraftPdfWithImages(): Promise<void> {
    if (typeof document === 'undefined') {
      await this.downloadCurrentDraftPdfTextOnly();
      return;
    }

    const title = this.currentSolution?.title || 'Untitled Solution';
    await this.renderPaginatedHtmlToPdf(
      this.buildStyledDraftPrintHtml(title),
      this.buildDraftFileName('pdf')
    );
  }

  private async renderPaginatedHtmlToPdf(html: string, filename: string): Promise<void> {
    const blob = await this.renderPaginatedHtmlToPdfBlob(html);
    this.triggerDownload(blob, filename);
  }

  private async renderPaginatedHtmlToPdfBlob(
    html: string,
    onProgress?: (message: string) => void | Promise<void>
  ): Promise<Blob> {
    if (typeof document === 'undefined') {
      return new Blob([], { type: 'application/pdf' });
    }

    const container = document.createElement('div');
    container.innerHTML = html;
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '0';
    container.style.width = '816px';
    container.style.background = '#f8fafc';
    container.style.padding = '0';
    container.style.boxSizing = 'border-box';
    container.querySelectorAll('img').forEach((img) => {
      img.setAttribute('crossorigin', 'anonymous');
      (img as HTMLImageElement).style.maxWidth = '100%';
      (img as HTMLImageElement).style.height = 'auto';
      (img as HTMLImageElement).style.display = 'block';
      (img as HTMLImageElement).style.margin = '18px auto';
    });

    document.body.appendChild(container);
    try {
      const { default: html2canvas } = await import('html2canvas');
      if (onProgress) {
        await onProgress('Preparing report pages...');
      }
      await this.waitForImages(container);
      const pageElements = this.paginateStyledDraftPrint(container);
      await this.waitForImages(container);

      const { default: jsPDF } = await import('jspdf');
      const pdf = new jsPDF('p', 'mm', 'letter');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      for (let page = 0; page < pageElements.length; page += 1) {
        if (onProgress) {
          await onProgress(`Rendering PDF page ${page + 1} of ${pageElements.length}...`);
        }
        const canvas = await html2canvas(pageElements[page], {
          backgroundColor: '#ffffff',
          scale: 2,
          useCORS: true,
          width: 816,
          height: 1056,
          windowWidth: 816,
          windowHeight: 1056,
          scrollX: 0,
          scrollY: 0,
        });

        if (page > 0) {
          pdf.addPage();
        }
        pdf.addImage(canvas, 'PNG', 0, 0, pageWidth, pageHeight);
        this.addHtmlLinkAnnotationsToPdf(pdf, pageElements[page], pageWidth, pageHeight);
        await this.yieldToBrowser();
      }

      if (onProgress) {
        await onProgress('Finalizing PDF download...');
      }
      return pdf.output('blob');
    } finally {
      document.body.removeChild(container);
    }
  }

  private addHtmlLinkAnnotationsToPdf(
    pdf: jsPDF,
    pageElement: HTMLElement,
    pageWidth: number,
    pageHeight: number
  ): void {
    const linkFn = (pdf as any).link;
    if (typeof linkFn !== 'function') {
      return;
    }

    const pageRect = pageElement.getBoundingClientRect();
    const scaleX = pageWidth / pageRect.width;
    const scaleY = pageHeight / pageRect.height;
    const anchors = Array.from(pageElement.querySelectorAll('a[href]')) as HTMLAnchorElement[];

    anchors.forEach((anchor) => {
      const url = anchor.href;
      if (!/^https?:\/\//i.test(url)) {
        return;
      }

      Array.from(anchor.getClientRects()).forEach((rect) => {
        const x = (rect.left - pageRect.left) * scaleX;
        const y = (rect.top - pageRect.top) * scaleY;
        const width = rect.width * scaleX;
        const height = rect.height * scaleY;
        if (width < 1 || height < 1) {
          return;
        }
        (pdf as any).link(x, y, width, height, { url });
      });
    });
  }

  private paginateStyledDraftPrint(container: HTMLElement): HTMLElement[] {
    const pagesHost = container.querySelector('.draft-pages');
    const source = container.querySelector('.draft-content-source');
    if (!(pagesHost instanceof HTMLElement) || !(source instanceof HTMLElement)) {
      return Array.from(container.querySelectorAll('.draft-page')) as HTMLElement[];
    }

    const state: { body: HTMLElement | null } = { body: null };
    const sourceNodes = Array.from(source.children) as HTMLElement[];

    const startPage = (): HTMLElement => {
      const page = document.createElement('section');
      page.className = 'draft-page draft-content-page';
      page.innerHTML = `
        <div class="draft-page-body draft-content"></div>
        <footer class="draft-page-footer">
          <span>Global Solutions Lab | Developing solutions for global and local problems.</span>
          <span class="draft-page-number"></span>
        </footer>
      `;
      pagesHost.appendChild(page);
      state.body = page.querySelector('.draft-page-body') as HTMLElement;
      return state.body;
    };

    const getBody = (): HTMLElement => state.body || startPage();

    for (const node of sourceNodes) {
      this.appendDraftPrintNode(node, getBody, startPage);
    }

    source.remove();
    const pages = Array.from(container.querySelectorAll('.draft-page')) as HTMLElement[];
    pages.forEach((page, index) => {
      const pageNumber = page.querySelector('.draft-page-number');
      if (pageNumber) {
        pageNumber.textContent = `${index + 1} / ${pages.length}`;
      }
    });
    return pages;
  }

  private appendDraftPrintNode(
    node: HTMLElement,
    getBody: () => HTMLElement,
    startPage: () => HTMLElement
  ): void {
    let body = getBody();
    const clone = node.cloneNode(true) as HTMLElement;
    body.appendChild(clone);

    if (!this.draftPrintBodyOverflows(body)) {
      return;
    }

    clone.remove();
    if (body.children.length > 0) {
      body = startPage();
      body.appendChild(node.cloneNode(true));
      if (!this.draftPrintBodyOverflows(body)) {
        return;
      }
      body.lastElementChild?.remove();
    }

    this.appendOversizedDraftPrintNode(node, getBody, startPage);
  }

  private appendOversizedDraftPrintNode(
    node: HTMLElement,
    getBody: () => HTMLElement,
    startPage: () => HTMLElement
  ): void {
    const tag = node.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      this.appendPagedListNode(node as HTMLOListElement | HTMLUListElement, getBody, startPage);
      return;
    }

    if (tag === 'table') {
      this.appendPagedTableNode(node as HTMLTableElement, getBody, startPage);
      return;
    }

    if (['p', 'blockquote', 'div', 'section'].includes(tag)) {
      this.appendPagedTextBlock(node, getBody, startPage);
      return;
    }

    const body = getBody();
    body.appendChild(node.cloneNode(true));
  }

  private appendPagedTextBlock(
    node: HTMLElement,
    getBody: () => HTMLElement,
    startPage: () => HTMLElement
  ): void {
    const text = this.normalizeWhitespace(node.textContent || '');
    if (!text) {
      return;
    }

    const words = text.split(/\s+/);
    let remaining = words;

    while (remaining.length) {
      let body = getBody();
      let low = 1;
      let high = remaining.length;
      let best = 0;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const testNode = this.cloneDraftTextBlock(node, remaining.slice(0, mid).join(' '));
        body.appendChild(testNode);
        const fits = !this.draftPrintBodyOverflows(body);
        testNode.remove();

        if (fits) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      if (best === 0) {
        body = startPage();
        const testNode = this.cloneDraftTextBlock(node, remaining[0]);
        body.appendChild(testNode);
        remaining = remaining.slice(1);
      } else {
        body.appendChild(this.cloneDraftTextBlock(node, remaining.slice(0, best).join(' ')));
        remaining = remaining.slice(best);
      }

      if (remaining.length) {
        startPage();
      }
    }
  }

  private cloneDraftTextBlock(source: HTMLElement, text: string): HTMLElement {
    const clone = source.cloneNode(false) as HTMLElement;
    clone.textContent = text;
    return clone;
  }

  private appendPagedListNode(
    node: HTMLOListElement | HTMLUListElement,
    getBody: () => HTMLElement,
    startPage: () => HTMLElement
  ): void {
    const tag = node.tagName.toLowerCase();
    let list = document.createElement(tag);

    const ensureList = (): HTMLElement => {
      let body = getBody();
      if (!list.parentElement || list.parentElement !== body) {
        list = document.createElement(tag);
        body.appendChild(list);
      }
      return body;
    };

    Array.from(node.children).forEach((item) => {
      let body = ensureList();
      const clone = item.cloneNode(true) as HTMLElement;
      list.appendChild(clone);

      if (!this.draftPrintBodyOverflows(body)) {
        return;
      }

      clone.remove();
      if (list.children.length === 0) {
        this.appendPagedTextBlock(item as HTMLElement, getBody, startPage);
        list = document.createElement(tag);
        return;
      }

      body = startPage();
      list = document.createElement(tag);
      body.appendChild(list);
      list.appendChild(item.cloneNode(true));

      if (this.draftPrintBodyOverflows(body)) {
        list.lastElementChild?.remove();
        this.appendPagedTextBlock(item as HTMLElement, getBody, startPage);
        list = document.createElement(tag);
      }
    });
  }

  private appendPagedTableNode(
    table: HTMLTableElement,
    getBody: () => HTMLElement,
    startPage: () => HTMLElement
  ): void {
    const headerRows = Array.from(table.querySelectorAll('thead tr'));
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    const directRows = Array.from(table.children).filter((child) => child.tagName.toLowerCase() === 'tr') as HTMLTableRowElement[];
    const rows = bodyRows.length ? bodyRows : directRows.length ? directRows : Array.from(table.querySelectorAll('tr'));
    const hasHeader = headerRows.length > 0;
    let pageParts: { body: HTMLElement; tableBody: HTMLElement } | null = null;
    const createdTables: Array<{ table: HTMLTableElement; tableBody: HTMLElement }> = [];

    const createTableOnPage = (): { body: HTMLElement; tableBody: HTMLElement } => {
      const body = getBody();
      const currentTable = table.cloneNode(false) as HTMLTableElement;
      if (hasHeader) {
        const thead = document.createElement('thead');
        headerRows.forEach((row) => thead.appendChild(row.cloneNode(true)));
        currentTable.appendChild(thead);
      }
      const currentBodySection = document.createElement('tbody');
      currentTable.appendChild(currentBodySection);
      body.appendChild(currentTable);
      createdTables.push({ table: currentTable, tableBody: currentBodySection });
      return { body, tableBody: currentBodySection };
    };

    const ensureTableOnPage = (): { body: HTMLElement; tableBody: HTMLElement } => {
      if (!pageParts) {
        pageParts = createTableOnPage();
      }
      return pageParts;
    };

    rows.forEach((row, index) => {
      pageParts = ensureTableOnPage();
      const clonedRow = row.cloneNode(true) as HTMLTableRowElement;
      pageParts.tableBody.appendChild(clonedRow);

      if (!this.draftPrintBodyOverflows(pageParts.body)) {
        return;
      }

      clonedRow.remove();
      if (pageParts.tableBody.children.length === 0) {
        // A single row is taller than the usable page body. Keep it intact rather than
        // slicing text pixels; the row may overflow, but ordinary rows still paginate cleanly.
        pageParts.tableBody.appendChild(row.cloneNode(true));
        pageParts = null;
        if (index < rows.length - 1) {
          startPage();
        }
        return;
      }

      startPage();
      pageParts = createTableOnPage();
      pageParts.tableBody.appendChild(row.cloneNode(true));
      if (this.draftPrintBodyOverflows(pageParts.body)) {
        pageParts = null;
        if (index < rows.length - 1) {
          startPage();
        }
      }
    });

    createdTables.forEach((entry) => {
      if (entry.tableBody.children.length === 0) {
        entry.table.remove();
      }
    });
  }

  private draftPrintBodyOverflows(body: HTMLElement): boolean {
    return body.scrollHeight > body.clientHeight + 1;
  }

  private buildStyledDraftPrintHtml(
    title: string,
    options: {
      bodyHtml?: string;
      sectionLabel?: string;
      documentHeading?: string;
      statusLabel?: string;
    } = {}
  ): string {
    const author = this.escapeHtml(this.getDraftAuthorName() || 'Unknown');
    const team = this.escapeHtml(this.getDraftTeamNames() || 'Individual draft');
    const generated = this.escapeHtml(
      new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
    const description = this.escapeHtml(
      this.toPlainText(this.currentSolution?.description || '').slice(0, 520) ||
        (options.documentHeading === 'Complete Body of Work'
          ? 'This export preserves every saved answer from Steps 1–4 together with the current Strategy Review.'
          : 'This export packages the current Step 5 draft into a polished working document for review, sharing, and continued refinement.')
    );
    const bodyHtml =
      options.bodyHtml ||
      this.currentDraftHtml ||
      this.textToHtml(this.currentDraftText);
    const sectionLabel = this.escapeHtml(
      options.sectionLabel || 'Step 5 Current Draft'
    );
    const documentHeading = this.escapeHtml(
      options.documentHeading || 'Current Draft'
    );
    const statusLabel = this.escapeHtml(
      options.statusLabel || 'Current draft'
    );

    return `
      <style>
        .draft-pdf-document {
          width: 816px;
          background: #f8fafc;
          font-family: Arial, Helvetica, sans-serif;
        }
        .draft-page {
          position: relative;
          box-sizing: border-box;
          width: 816px;
          height: 1056px;
          padding: 72px;
          background: #ffffff;
          color: #444441;
          font-family: Arial, Helvetica, sans-serif;
          line-height: 1.55;
          overflow: hidden;
        }
        .draft-page * { box-sizing: border-box; }
        .draft-page-body {
          height: 872px;
          overflow: hidden;
        }
        .draft-content-source {
          position: absolute;
          left: -99999px;
          top: 0;
          width: 672px;
          visibility: hidden;
          pointer-events: none;
          font-family: Arial, Helvetica, sans-serif;
          line-height: 1.55;
        }
        .draft-kicker {
          margin: 0 0 16px;
          text-align: center;
          color: #0f766e;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }
        .draft-title {
          margin: 0 auto 18px;
          max-width: 650px;
          text-align: center;
          color: #111827;
          font-size: 34px;
          line-height: 1.12;
          font-weight: 800;
        }
        .draft-rule {
          width: 150px;
          height: 4px;
          margin: 0 auto 30px;
          background: #1d9e75;
        }
        .draft-meta {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 0;
          margin: 0 0 28px;
          border: 1px solid #d8dee4;
        }
        .draft-meta div {
          min-height: 86px;
          padding: 14px 12px;
          border-right: 1px solid #d8dee4;
          background: #f8fafc;
          text-align: center;
        }
        .draft-meta div:nth-child(2) { background: #e6f1fb; }
        .draft-meta div:last-child { border-right: 0; }
        .draft-meta span {
          display: block;
          margin-bottom: 7px;
          color: #64748b;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .draft-meta strong {
          display: block;
          color: #111827;
          font-size: 13px;
          line-height: 1.35;
        }
        .draft-callout {
          margin: 0 0 34px;
          padding: 16px 20px;
          border-left: 8px solid #1d9e75;
          background: #e1f5ee;
          color: #085041;
        }
        .draft-callout strong {
          display: block;
          margin-bottom: 7px;
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .draft-callout p {
          margin: 0;
          font-size: 14px;
          line-height: 1.55;
        }
        .draft-section-label {
          margin: 36px 0 8px;
          color: #0f766e;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
        }
        .draft-content h1 {
          margin: 0 0 18px;
          color: #111827;
          font-size: 28px;
          line-height: 1.18;
        }
        .draft-content h2 {
          margin: 30px 0 12px;
          color: #0f766e;
          font-size: 21px;
          line-height: 1.25;
        }
        .draft-content h3,
        .draft-content h4,
        .draft-content h5,
        .draft-content h6 {
          margin: 24px 0 10px;
          color: #185fa5;
          font-size: 16px;
          line-height: 1.3;
        }
        .draft-content p,
        .draft-content li {
          color: #444441;
          font-size: 14px;
          line-height: 1.58;
        }
        .draft-content ul,
        .draft-content ol {
          margin: 8px 0 18px 22px;
          padding: 0;
        }
        .draft-content li { margin: 0 0 7px; padding-left: 4px; }
        .draft-content blockquote {
          margin: 22px 0;
          padding: 14px 18px;
          border-left: 7px solid #185fa5;
          background: #e6f1fb;
          color: #0f3f71;
        }
        .draft-content table {
          width: 100%;
          margin: 22px 0;
          border-collapse: collapse;
          table-layout: fixed;
          font-size: 12px;
        }
        .draft-content th {
          padding: 11px 12px;
          border: 1px solid #cbd5e1;
          background: #0f766e;
          color: #ffffff;
          text-align: left;
        }
        .draft-content td {
          padding: 11px 12px;
          border: 1px solid #cbd5e1;
          color: #334155;
          vertical-align: middle;
        }
        .draft-content tr:nth-child(even) td { background: #f8fafc; }
        .draft-content figcaption {
          margin: -8px 0 18px;
          color: #64748b;
          font-size: 12px;
          font-style: italic;
          text-align: center;
        }
        .draft-page-footer {
          position: absolute;
          left: 72px;
          right: 72px;
          bottom: 42px;
          display: flex;
          justify-content: space-between;
          gap: 24px;
          padding-top: 12px;
          border-top: 1px solid #d8dee4;
          color: #6b7280;
          font-size: 11px;
        }
      </style>
      <article class="draft-pdf-document">
        <section class="draft-page draft-cover-page">
          <div class="draft-page-body">
            <p class="draft-kicker">GLOBAL SOLUTIONS LAB DRAFT</p>
            <h1 class="draft-title">${this.escapeHtml(title)}</h1>
            <div class="draft-rule"></div>
            <section class="draft-meta">
              <div><span>Author</span><strong>${author}</strong></div>
              <div><span>Team</span><strong>${team}</strong></div>
              <div><span>Generated</span><strong>${generated}</strong></div>
            </section>
            <section class="draft-callout">
              <strong>${documentHeading}</strong>
              <p>${description}</p>
            </section>
            <section class="draft-meta">
              <div><span>Source</span><strong>Playground Steps</strong></div>
              <div><span>Format</span><strong>DOCX primary, PDF mirror</strong></div>
              <div><span>Status</span><strong>${statusLabel}</strong></div>
            </section>
          </div>
          <footer class="draft-page-footer">
            <span>Global Solutions Lab | Developing solutions for global and local problems.</span>
            <span class="draft-page-number"></span>
          </footer>
        </section>
        <div class="draft-pages"></div>
        <section class="draft-content-source draft-content">
          <p class="draft-section-label">${sectionLabel}</p>
          <h1>${documentHeading}</h1>
          ${bodyHtml}
        </section>
      </article>
    `;
  }

  private async downloadCurrentDraftPdfTextOnly(): Promise<void> {
    const { default: jsPDF } = await import('jspdf');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginLeft = 22;
    const marginRight = 22;
    const contentWidth = pageWidth - marginLeft - marginRight;
    let yPos = 22;

    const title = this.currentSolution?.title || 'Untitled Solution';
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text(title, marginLeft, yPos);
    yPos += 10;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);

    const lines = pdf.splitTextToSize(this.currentDraftText, contentWidth);
    for (const line of lines) {
      if (yPos + 6 > pageHeight - 22) {
        pdf.addPage();
        yPos = 22;
      }
      pdf.text(line, marginLeft, yPos);
      yPos += 6;
    }

    pdf.save(this.buildDraftFileName('pdf'));
  }

  private async buildDocxParagraphsFromHtml(html: string): Promise<DraftDocxBlock[]> {
    if (!html || typeof document === 'undefined') {
      return this.currentDraftText
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => this.draftBodyParagraph(line));
    }

    const parser = new DOMParser();
    const parsed = parser.parseFromString(html, 'text/html');
    const paragraphs: DraftDocxBlock[] = [];
    const bodyChildren = Array.from(parsed.body.children);

    for (const element of bodyChildren) {
      await this.appendDocxFromElement(element as HTMLElement, paragraphs);
    }

    return paragraphs;
  }

  private async appendDocxFromElement(element: HTMLElement, paragraphs: DraftDocxBlock[]): Promise<void> {
    const tag = element.tagName.toLowerCase();

    if (tag === 'img') {
      const imageParagraph = await this.buildImageParagraph(element as HTMLImageElement);
      if (imageParagraph) {
        paragraphs.push(imageParagraph);
      }
      return;
    }

    if (tag === 'figure') {
      const img = element.querySelector('img');
      if (img) {
        const imageParagraph = await this.buildImageParagraph(img as HTMLImageElement);
        if (imageParagraph) {
          paragraphs.push(imageParagraph);
        }
      }
      const caption = element.querySelector('figcaption')?.textContent?.trim();
      if (caption) {
        paragraphs.push(this.draftCaption(caption));
      }
      return;
    }

    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
      const headingText = element.textContent?.trim();
      if (headingText) {
        const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
        paragraphs.push(this.draftHeading(headingText, level));
      }
      return;
    }

    if (tag === 'blockquote') {
      const quote = this.extractElementText(element);
      if (quote) {
        paragraphs.push(this.draftCallout('Key passage', quote, 'E6F1FB', '185FA5', '0F3F71'));
      }
      return;
    }

    if (tag === 'table') {
      const table = this.buildDraftDocxTable(element as HTMLTableElement);
      if (table) {
        paragraphs.push(table);
        paragraphs.push(this.draftSpacer(120));
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(element.querySelectorAll('li'));
      for (const item of items) {
        const itemText = this.extractElementText(item as HTMLElement);
        if (itemText) {
          paragraphs.push(this.draftListParagraph(itemText, tag === 'ol'));
        }
        const img = item.querySelector('img');
        if (img) {
          const imageParagraph = await this.buildImageParagraph(img as HTMLImageElement);
          if (imageParagraph) {
            paragraphs.push(imageParagraph);
          }
        }
      }
      return;
    }

    let buffer = '';
    const childNodes = Array.from(element.childNodes);
    if (!childNodes.length) {
      const textContent = this.extractElementText(element);
      if (textContent) {
        paragraphs.push(this.draftBodyParagraph(textContent));
      }
      return;
    }

    for (const node of childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent?.trim();
        if (text) {
          buffer = buffer ? `${buffer} ${text}` : text;
        }
        continue;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        continue;
      }

      const childElement = node as HTMLElement;
      const childTag = childElement.tagName.toLowerCase();

      if (childTag === 'br') {
        if (buffer) {
          paragraphs.push(this.draftBodyParagraph(buffer));
          buffer = '';
        }
        continue;
      }

      if (childTag === 'img') {
        if (buffer) {
          paragraphs.push(this.draftBodyParagraph(buffer));
          buffer = '';
        }
        const imageParagraph = await this.buildImageParagraph(childElement as HTMLImageElement);
        if (imageParagraph) {
          paragraphs.push(imageParagraph);
        }
        continue;
      }

      const childText = this.extractElementText(childElement);
      if (childText) {
        buffer = buffer ? `${buffer} ${childText}` : childText;
      }
    }

    if (buffer) {
      paragraphs.push(this.draftBodyParagraph(buffer));
    }
  }

  private extractElementText(element: HTMLElement): string {
    return this.normalizeWhitespace(element.textContent || '');
  }

  private buildDraftDocxTable(tableElement: HTMLTableElement): Table | null {
    const rowElements = Array.from(tableElement.querySelectorAll('tr'));
    if (!rowElements.length) {
      return null;
    }

    const rows = rowElements
      .map((row) => Array.from(row.children).map((cell) => this.extractElementText(cell as HTMLElement)))
      .filter((cells) => cells.some(Boolean));

    const columnCount = Math.min(5, Math.max(...rows.map((row) => row.length), 1));
    const widths = this.equalColumnWidths(9360, columnCount);

    return new this.docx!.Table({
      width: { size: 9360, type: this.docx!.WidthType.DXA },
      columnWidths: widths,
      rows: rows.map((cells, rowIndex) =>
        new this.docx!.TableRow({
          children: widths.map((width, cellIndex) => {
            const value = cells[cellIndex] || '';
            const isHeader =
              rowIndex === 0 &&
              Array.from(rowElements[0].children).some((cell) => cell.tagName.toLowerCase() === 'th');
            return new this.docx!.TableCell({
              width: { size: width, type: this.docx!.WidthType.DXA },
              borders: this.draftBorders('CBD5E1'),
              shading: { fill: isHeader ? '0F766E' : rowIndex % 2 === 0 ? 'F8FAFC' : 'FFFFFF', type: this.docx!.ShadingType.CLEAR },
              verticalAlign: this.docx!.VerticalAlign.CENTER,
              margins: { top: 120, bottom: 120, left: 140, right: 140 },
              children: [
                new this.docx!.Paragraph({
                  spacing: { before: 0, after: 0, line: 260 },
                  children: [
                    new this.docx!.TextRun({
                      text: value,
                      font: 'Arial',
                      size: isHeader ? 18 : 20,
                      color: isHeader ? 'FFFFFF' : '334155',
                      bold: isHeader,
                    }),
                  ],
                }),
              ],
            });
          }),
        })
      ),
    });
  }

  private async buildImageParagraph(image: HTMLImageElement): Promise<Paragraph | null> {
    const src = image.getAttribute('src');
    if (!src) {
      return null;
    }

    try {
      const imageData = await this.fetchImageData(src);
      if (!imageData) {
        return new this.docx!.Paragraph(`Image: ${src}`);
      }
      const { data, width, height, type } = imageData;
      return new this.docx!.Paragraph({
        alignment: this.docx!.AlignmentType.CENTER,
        spacing: { before: 140, after: 140 },
        children: [
          new this.docx!.ImageRun({
            data,
            type,
            transformation: { width, height },
          }),
        ],
      });
    } catch (error) {
      console.warn('Failed to embed image in docx:', error);
      return new this.docx!.Paragraph(`Image: ${src}`);
    }
  }

  private async fetchImageData(
    src: string
  ): Promise<{ data: ArrayBuffer; width: number; height: number; type: 'png' | 'jpg' | 'gif' | 'bmp' } | null> {
    const response = await fetch(src);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status}`);
    }
    const blob = await response.blob();
    const type = this.mapImageType(blob.type);
    if (!type) {
      return null;
    }
    const arrayBuffer = await blob.arrayBuffer();
    const dimensions = await this.getImageDimensions(blob);
    const maxWidth = 520;
    const scale = Math.min(1, maxWidth / dimensions.width);
    return {
      data: arrayBuffer,
      width: Math.round(dimensions.width * scale),
      height: Math.round(dimensions.height * scale),
      type,
    };
  }

  private getImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      if (typeof document === 'undefined') {
        resolve({ width: 520, height: 300 });
        return;
      }
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ width: img.naturalWidth || 520, height: img.naturalHeight || 300 });
      };
      img.onerror = (error) => {
        URL.revokeObjectURL(url);
        reject(error);
      };
      img.src = url;
    });
  }

  private mapImageType(mime: string): 'png' | 'jpg' | 'gif' | 'bmp' | null {
    const normalized = (mime || '').toLowerCase();
    if (normalized.includes('png')) {
      return 'png';
    }
    if (normalized.includes('jpeg') || normalized.includes('jpg')) {
      return 'jpg';
    }
    if (normalized.includes('gif')) {
      return 'gif';
    }
    if (normalized.includes('bmp')) {
      return 'bmp';
    }
    return null;
  }

  private async waitForImages(container: HTMLElement): Promise<void> {
    const images = Array.from(container.querySelectorAll('img'));
    await Promise.all(
      images.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
            } else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          })
      )
    );
  }

  private clampText(value: string, limit: number): string {
    if (!value) {
      return '';
    }
    return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
  }
}
