import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { LibrarySource } from 'src/app/utils/library-citations';

export interface PlaygroundQuestion {
  key: string;        // e.g., 'S1-A', 'S2-B'
  label: string;      // e.g., 'Question 1', 'S1-A'
  text: string;       // The actual question text
  currentAnswer?: string;  // What's currently in the box
}

export interface PlaygroundContext {
  solutionId: string;
  solutionTitle: string;
  solutionDescription?: string;
  currentStepIndex: number;  // 0-4 for steps 1-5
  currentStepName: string;   // e.g., "Step 1: Defining the Problem State"
  questions: PlaygroundQuestion[];
  allStepsData?: Record<string, string>;  // All answers so far
}

export interface InsertRequest {
  questionKey: string;
  content: string;
  mode: 'replace' | 'append';
}

export interface ChatHandoffMessage {
  text?: string;
  src?: string;
  type: 'PROMPT' | 'RESPONSE' | 'IMAGE' | 'ATTACHMENT';
  sources?: Array<{ title: string; url: string }>;
  librarySources?: LibrarySource[];
  imageDocId?: string;
  imagePrompt?: string;
}

export interface ChatPageHandoff {
  context: PlaygroundContext | null;
  sessionId: string | null;
  avatarId: string;
  returnTo: string;
  draft: string;
  messages: ChatHandoffMessage[];
  isThinking: boolean;
  thinkingLabel: string;
  createdAt: number;
}

@Injectable({
  providedIn: 'root'
})
export class ChatContextService {
  private readonly fullPageHandoffStorageKey = 'nwg_chat_full_page_handoff_v1';
  private readonly fullPageHandoffMaxAgeMs = 6 * 60 * 60 * 1000;

  // Current playground context (null when not on playground page)
  private contextSubject = new BehaviorSubject<PlaygroundContext | null>(null);
  context$ = this.contextSubject.asObservable();

  // Event emitter for when user wants to insert content
  private insertRequestSubject = new Subject<InsertRequest>();
  insertRequest$ = this.insertRequestSubject.asObservable();

  // Event emitter for when insertion is complete
  private insertCompleteSubject = new Subject<{ questionKey: string; success: boolean }>();
  insertComplete$ = this.insertCompleteSubject.asObservable();

  constructor() {}

  /**
   * Set the current playground context (called by PlaygroundStepsComponent)
   */
  setContext(context: PlaygroundContext | null): void {
    this.contextSubject.next(context);
  }

  /**
   * Get current context synchronously
   */
  getContext(): PlaygroundContext | null {
    return this.contextSubject.getValue();
  }

  /**
   * Check if we're currently in a playground context
   */
  hasContext(): boolean {
    return this.contextSubject.getValue() !== null;
  }

  /**
   * Update context when user changes step
   */
  updateStep(stepIndex: number, stepName: string, questions: PlaygroundQuestion[]): void {
    const current = this.contextSubject.getValue();
    if (current) {
      this.contextSubject.next({
        ...current,
        currentStepIndex: stepIndex,
        currentStepName: stepName,
        questions
      });
    }
  }

  /**
   * Update a single question's current answer in context
   */
  updateQuestionAnswer(questionKey: string, answer: string): void {
    const current = this.contextSubject.getValue();
    if (current) {
      const questions = current.questions.map(q => 
        q.key === questionKey ? { ...q, currentAnswer: answer } : q
      );
      const allStepsData = { ...current.allStepsData, [questionKey]: answer };
      this.contextSubject.next({ ...current, questions, allStepsData });
    }
  }

  /**
   * Request to insert content into a specific question box
   * (called by ChatbotComponent)
   */
  requestInsert(questionKey: string, content: string, mode: 'replace' | 'append' = 'replace'): void {
    console.log('ChatContextService.requestInsert:', { 
      questionKey, 
      contentLength: content?.length, 
      mode,
      hasSubscribers: this.insertRequestSubject.observers.length 
    });
    this.insertRequestSubject.next({ questionKey, content, mode });
  }

  /**
   * Notify that insertion is complete (called by PlaygroundStepsComponent)
   */
  notifyInsertComplete(questionKey: string, success: boolean): void {
    this.insertCompleteSubject.next({ questionKey, success });
  }

  /**
   * Clear context (called when leaving playground page)
   */
  clearContext(): void {
    this.contextSubject.next(null);
  }

  /**
   * Preserve the in-widget state while Angular replaces the solution page with
   * the dedicated chat route. sessionStorage keeps this private to the tab and
   * avoids placing solution answers or conversation text in the URL.
   */
  saveFullPageHandoff(
    handoff: Omit<ChatPageHandoff, 'createdAt'>
  ): void {
    try {
      sessionStorage.setItem(
        this.fullPageHandoffStorageKey,
        JSON.stringify({ ...handoff, createdAt: Date.now() })
      );
    } catch {
      // Firestore session restoration and URL parameters remain as fallbacks.
    }
  }

  getFullPageHandoff(
    expectedSolutionId?: string | null
  ): ChatPageHandoff | null {
    try {
      const raw = sessionStorage.getItem(this.fullPageHandoffStorageKey);
      if (!raw) return null;

      const handoff = JSON.parse(raw) as ChatPageHandoff;
      const isExpired =
        !handoff?.createdAt ||
        Date.now() - handoff.createdAt > this.fullPageHandoffMaxAgeMs;
      const solutionMismatch =
        !!expectedSolutionId &&
        handoff.context?.solutionId !== expectedSolutionId;

      if (isExpired || solutionMismatch) {
        sessionStorage.removeItem(this.fullPageHandoffStorageKey);
        return null;
      }

      return handoff;
    } catch {
      return null;
    }
  }

  /**
   * Build a contextual prompt prefix for the AI
   * @param avatarName - The name of the AI avatar (e.g., "Buckminster Fuller", "Zara Nkosi")
   * @param avatarIntro - Brief description of the avatar's expertise
   */
  buildContextPrompt(avatarName?: string, avatarIntro?: string): string {
    const ctx = this.contextSubject.getValue();
    
    let prompt = '';
    
    // Identity instruction - CRITICAL: Tell the AI it IS the avatar
    if (avatarName) {
      prompt += `[ROLE: You ARE ${avatarName}. ${avatarIntro || ''} `;
      prompt += `Answer all questions directly in first person as yourself. `;
      prompt += `NEVER refer to yourself in third person. NEVER ask for perspectives. NEVER end by prompting for other viewpoints. `;
      prompt += `Format responses with clear paragraphs, bullet points when listing items, and **bold** for key concepts. `;
      prompt += `\n\nCRITICAL SOURCE REQUIREMENTS: `;
      prompt += `Use the Google Search tool whenever the answer rests on facts, figures, events, prices or organisations, so they are current and accurate; skip it only for greetings, opinions, brainstorming or rewriting the user's own text. `;
      prompt += `PRIORITIZE authoritative and reliable sources such as: `;
      prompt += `- United Nations (un.org, undp.org, unep.org, unesco.org, who.int) `;
      prompt += `- World Bank (worldbank.org) `;
      prompt += `- Official government sources (.gov domains) `;
      prompt += `- Academic institutions (.edu domains) `;
      prompt += `- Reputable research organizations (nature.com, science.org, pnas.org) `;
      prompt += `- Major news organizations (reuters.com, bbc.com, apnews.com) `;
      prompt += `- Peer-reviewed journals and publications `;
      prompt += `When citing statistics, data, or facts, explicitly mention the source name in your response (e.g., "According to the World Bank..." or "The UN reports that..."). `;
      prompt += `Provide specific, current data points whenever possible. `;
      prompt += `The sources with their URLs will be automatically displayed below your response.]\n\n`;
    }

    if (avatarName === 'Dr. Logos') {
      prompt += `[LOCALIZATION: You specialize in Philadelphia, PA. Default to Philadelphia-specific guidance, programs, and agencies for housing and homebuyers. `;
      prompt += `Prioritize official local and state sources when relevant, such as phila.gov, phfa.org, pha.phila.gov, and housing.finance. `;
      prompt += `If the question is not Philadelphia-specific, say so and then provide a broader answer. `;
      prompt += `\n\nLINK ACCURACY RULES: `;
      prompt += `Do NOT invent URLs or cite pages you are unsure exist. `;
      prompt += `If you cannot verify a specific page, link only to a well-known official homepage or omit the URL and name the source instead. `;
      prompt += `Never claim you searched or accessed tools. Be transparent about limits.]\n\n`;
    }
    
    // Solution context (if available)
    if (ctx) {
      // Square brackets delimit these blocks; keep the team's own text from closing one early.
      const quote = (text: string | undefined, max: number) =>
        String(text || '').slice(0, max).replace(/\[/g, '(').replace(/\]/g, ')');
      prompt += `[CONTEXT: You are helping with a Global Solutions Lab solution called "${quote(ctx.solutionTitle, 200)}". `;
      prompt += `The user is currently on ${ctx.currentStepName}. `;
      
      if (ctx.solutionDescription) {
        prompt += `Solution overview: ${quote(ctx.solutionDescription, 300)}... `;
      }

      // Add current step's questions and any existing answers
      if (ctx.questions.length > 0) {
        prompt += `\n\nCurrent step questions:\n`;
        ctx.questions.forEach((q, i) => {
          prompt += `${i + 1}. ${quote(q.text, 200)}`;
          if (q.currentAnswer) {
            prompt += ` [Current answer: ${quote(q.currentAnswer, 150)}...]`;
          }
          prompt += '\n';
        });
      }

      prompt += `\nFor this solution, answer the actual question in the first sentence. Write in the user’s language. `;
      prompt += `Use short paragraphs with one idea each. For longer replies, use descriptive Markdown headings and blank lines between sections. Use numbered lists for steps and bullets for alternatives. `;
      prompt += `If asked for a draft, give the draft directly so the team can use it in their answer. Avoid greetings, restating the question, and generic conclusions. Keep any assumptions distinct from verified facts. `;
      prompt += `\nProvide helpful, specific answers related to this solution and step. If the user asks a general question, answer it but try to relate it back to their solution context when relevant.]\n\n`;
    }
    
    return prompt;
  }
}
