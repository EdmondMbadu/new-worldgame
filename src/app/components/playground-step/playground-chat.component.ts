import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, Input, SecurityContext, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { PlaygroundReplyPipe, renderReply } from './playground-reply.pipe';
import { RouterLink } from '@angular/router';
import { ChatbotComponent, DisplayMessage } from '../chatbot/chatbot.component';
import { PlaygroundQuestion } from '../../services/chat-context.service';

type Sheet = 'guides' | 'history' | 'ask' | 'insert' | 'video' | 'image';

@Component({
  selector: 'app-playground-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CdkTrapFocus, PlaygroundReplyPipe],
  templateUrl: './playground-chat.component.html',
  styleUrls: ['./playground-chat.component.css'],
})
export class PlaygroundChatComponent extends ChatbotComponent {
  @Input() language = 'en';
  @Input() questions: string[] = [];
  @ViewChild('message') private message?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('launcher') private launcher?: ElementRef<HTMLButtonElement>;
  @ViewChild('sheet') private sheet?: ElementRef<HTMLDialogElement>;
  @ViewChild('thread') private thread?: ElementRef<HTMLElement>;

  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly view = inject(ChangeDetectorRef);
  mobile = typeof window !== 'undefined' && window.innerWidth <= 700;
  sheetView: Sheet | null = null;
  pendingInsert?: DisplayMessage;
  sending = false;
  sendFailed = false;
  insertFailed = false;
  private followThread = true;
  private revealReply = false;

  get fr(): boolean { return this.language === 'fr'; }

  get busy(): boolean {
    return this.isLoadingSession || this.sending || this.uiPhase === 'thinking' || !!this.responses.at(-1)?.streaming;
  }

  @HostListener('window:resize')
  syncWidth(): void {
    this.mobile = window.innerWidth <= 700;
  }

  override ngOnInit(): void {
    super.ngOnInit();
    this.chatContext.insertComplete$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      this.insertFailed = !result.success;
    });
  }

  override startNewConversation(): void {
    super.startNewConversation();
    this.sendFailed = this.insertFailed = false;
    this.insertSuccess = null;
    this.errorMsg = '';
  }

  override openBot(questionIndex?: number): void {
    super.openBot();
    const question = questionIndex === undefined ? undefined : this.availableQuestions[questionIndex];
    if (question && !this.prompt.trim()) this.prompt = this.draftFor(question);
    this.followThread = true;
    requestAnimationFrame(() => {
      if (this.responses.length) this.scrollToBottom('auto');
      if (window.matchMedia('(pointer: fine)').matches || question) {
        this.message?.nativeElement.focus({ preventScroll: true });
      } else {
        this.thread?.nativeElement.focus({ preventScroll: true });
      }
    });
  }

  override toggleBot(): void {
    if (!this.showBot) {
      this.openBot();
      return;
    }
    super.toggleBot();
    this.isFullScreen = false;
    requestAnimationFrame(() => this.launcher?.nativeElement.focus({ preventScroll: true }));
  }

  @HostListener('document:keydown.escape', ['$event'])
  dismissPanel(event: KeyboardEvent): void {
    if (!this.showBot || this.sheet?.nativeElement.open || event.defaultPrevented) return;
    if (this.isFullScreen) this.toggleFullScreen();
    else if (this.thread?.nativeElement.parentElement?.contains(event.target as Node)) this.toggleBot();
  }

  questionText(question: PlaygroundQuestion): string {
    // Chat context limits each question to 200 characters. Use the worksheet copy for the draft.
    const index = this.availableQuestions.indexOf(question);
    const text = this.questions[index] || question.text;
    return text.split(/\s+\((?:Answer|If you|For this|Répondez|Si vous|Pour cette)/i)[0].trim();
  }

  private draftFor(question: PlaygroundQuestion): string {
    const verb = question.currentAnswer?.trim()
      ? (this.fr ? 'Aide-moi à améliorer ma réponse' : 'Help me improve my answer')
      : (this.fr ? 'Aide-moi à répondre' : 'Help me answer');
    return verb + ' (' + this.getQuestionLabel(question.key) + ')\n\n' + this.questionText(question);
  }

  askAbout(question: PlaygroundQuestion): void {
    this.sheet?.nativeElement.close();
    const draft = this.draftFor(question);
    const previous = this.prompt.trim();
    if (!previous.endsWith(draft)) this.prompt = previous ? previous + '\n' + draft : draft;
    this.message?.nativeElement.focus();
  }

  showSheet(view: Sheet, response?: DisplayMessage): void {
    this.sheetView = view;
    if (view === 'insert') this.pendingInsert = response;
    if (view === 'image' && response?.src) this.openImagePreview(response.src, response.imagePrompt);
    if (view === 'video') this.openIntroVideo();
    // Render the heading and close button before the browser moves focus into the dialog.
    this.view.detectChanges();
    const dialog = this.sheet?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    if (dialog) dialog.scrollTop = 0;
  }

  resetSheet(): void {
    if (this.showIntroVideoModal) this.closeIntroVideo();
    if (this.imagePreview) this.closeImagePreview();
    this.pendingInsert = undefined;
    this.sheetView = null;
  }

  addToAnswer(key: string): void {
    const item = this.pendingInsert;
    if (!item || this.insertingTo) return;
    this.insertFailed = false;
    this.insertSuccess = null;
    this.sheet?.nativeElement.close();
    if (item.type === 'IMAGE' && item.src) this.insertImageToQuestion(key, item.src, item.imagePrompt);
    else if (item.text) {
      // Use the same paragraphs and lists in the editor as in the chat.
      const content = this.sanitizer.sanitize(SecurityContext.HTML, renderReply(item.text));
      if (!content) {
        this.insertFailed = true;
        return;
      }
      this.insertingTo = key;
      this.chatContext.requestInsert(key, content, 'append');
    }
  }

  override async submitPrompt(): Promise<void> {
    if (this.busy || this.uploading || (!this.prompt.trim() && !this.previews.length)) return;
    this.revealReply = false;
    this.followThread = true;
    this.sendFailed = false;
    this.errorMsg = '';
    this.sending = true;
    try {
      await super.submitPrompt();
    } catch {
      this.sendFailed = true;
    } finally {
      this.sending = false;
    }
  }

  // The server delivers a finished answer. Show it in one pass so lists and
  // headings stay in place, even for a long draft on a narrow screen.
  protected override typewriterEffect(text: string, message: DisplayMessage, done: () => void): void {
    this.revealReply = true;
    message.text = text;
    done();
  }

  onThreadScroll(): void {
    const box = this.thread?.nativeElement;
    if (box) this.followThread = box.scrollHeight - box.clientHeight - box.scrollTop < 70;
  }

  override scrollToBottom(behavior: ScrollBehavior = 'auto'): void {
    const box = this.thread?.nativeElement;
    if (!box) return;
    if (this.revealReply) {
      if (!this.followThread) return;
      const reply = box.querySelector<HTMLElement>('article:last-of-type .reply');
      const article = reply?.closest('article');
      if (article) {
        const top = box.scrollTop + article.getBoundingClientRect().top - box.getBoundingClientRect().top;
        box.scrollTop = Math.max(0, top - 16);
        return;
      }
    }
    box.scrollTo({ top: box.scrollHeight, behavior });
  }

  override loadSession(sessionId: string, messages: DisplayMessage[] = []): void {
    this.revealReply = false;
    super.loadSession(sessionId, messages);
  }

  async copyMessage(item: DisplayMessage, index: number, article: HTMLElement): Promise<void> {
    const reply = article.querySelector<HTMLElement>('.reply');
    const plain = reply?.innerText || item.text || '';
    try {
      if (reply && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          'text/html': new Blob([reply.innerHTML], { type: 'text/html' }),
        })]);
      } else {
        await navigator.clipboard.writeText(plain);
      }
      this.singleCopyStates[index] = 'Copied!';
    } catch {
      this.singleCopyStates[index] = 'error';
    }
    setTimeout(() => this.singleCopyStates[index] = '', 2000);
  }
}
