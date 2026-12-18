// src/app/pages/avatar-detail/avatar-detail.component.ts
import { Component, OnInit, ViewChild, ElementRef, HostListener, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AngularFirestore, AngularFirestoreDocument } from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { lastValueFrom, Subscription, takeWhile, timeout } from 'rxjs';
import { AiGuide, AvatarRegistryService } from '../../services/avatar-registry.service';
import { AuthService } from '../../services/auth.service';
import { ChatBotService } from '../../services/chat-bot.service';
import { BoxService } from '../../services/box.service';
import { VoiceService } from '../../services/voice.service';
import {
  LibrarySource,
  protectLibraryCitations,
  sanitizeLibrarySources,
  stripLibraryTags,
} from '../../utils/library-citations';

interface DisplayMessage {
  text: string;
  type: 'PROMPT' | 'RESPONSE';
  loading?: boolean;
  html?: string;
  /** Solutions Library entries the reply cites as [L1], [L2]… */
  librarySources?: LibrarySource[];
}

interface AvatarIntroVideo {
  title: string;
  url: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  size: number;
  createdAt?: any;
  createdBy?: string;
  updatedAt?: any;
  updatedBy?: string;
}

@Component({
  selector: 'app-avatar-detail',
  templateUrl: './avatar-detail.component.html',
  styleUrl: './avatar-detail.component.css',
  standalone: false,
})
export class AvatarDetailComponent implements OnInit, OnDestroy {
  @ViewChild('messages') messages?: ElementRef<HTMLDivElement>;
  @ViewChild('promptInput') promptInput?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('player') player?: ElementRef<HTMLVideoElement>;
  @ViewChild('preview') preview?: ElementRef<HTMLDialogElement>;
  @ViewChild('about') about?: ElementRef<HTMLDetailsElement>;

  avatar!: AiGuide;
  allAvatars: AiGuide[] = [];
  draft = '';
  waiting = false;
  playbackFailed = false;
  private answer?: Subscription;
  private session = 0;
  private scrollFrame = 0;
  status = '';
  errorMsg = '';
  singleCopyStates: string[] = [];
  responses: DisplayMessage[] = [];
  voiceStatus = '';
  isRecording = false;
  voiceProcessing = false;
  autoSpeak = false;
  private readonly voiceLanguage = 'en-US';
  conversationMode = false;
  private readonly maxConversationRecordingMs = 15000;
  private conversationTimeoutHandle?: number;
  private autoSpeakBeforeConversation: boolean | null = null;
  private suppressNextAutoListen = false;
  private lastAssistantSpeechText = '';
  private lastAssistantSpeechTextNormalized = '';
  introVideo: AvatarIntroVideo | null = null;
  showVideoEditor = false;
  videoTitle = '';
  selectedVideoFile: File | null = null;
  videoError = '';
  videoStatus = '';
  videoUploadProgress: number | null = null;
  isSavingVideo = false;
  isDeletingVideo = false;
  isEditMode = false;
  private introVideoSub?: Subscription;
  private currentAvatarSlug = '';

  /** NEW: persistent guest id for anonymous users */
  private guestId = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private registry: AvatarRegistryService,
    private afs: AngularFirestore,
    private storage: AngularFireStorage,
    public chat: ChatBotService,
    public auth: AuthService,
    private box: BoxService,
    public voice: VoiceService,
  ) {}

  get isAdmin(): boolean {
    const user = this.auth?.currentUser;
    return String(user?.admin).toLowerCase() === 'true' || user?.role === 'admin';
  }

  /** NEW: unify actor id so backend can attribute prompts */
  get actorId(): string {
    return (this.auth?.currentUser as any)?.uid || this.guestId;
  }
  get actorType(): 'USER' | 'GUEST' {
    return this.isLoggedIn ? 'USER' : 'GUEST';
  }

  ngOnInit(): void {
    this.guestId = this.ensureGuestId();

    this.allAvatars = this.registry.getAll();
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug');
      if (!slug) {
        this.router.navigate(['/other-ais']);
        return;
      }

      this.loadAvatar(slug);
    });
  }

  ngOnDestroy(): void {
    this.resetSession();
    this.introVideoSub?.unsubscribe();
    document.body.style.overflow = '';
  }

  /** NEW: create or restore a stable guest id */
  private ensureGuestId(): string {
    try {
      const k = 'nw_guest_id';
      let id = localStorage.getItem(k) || '';
      if (!id) {
        id = 'guest_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(k, id);
      }
      return id;
    } catch {
      // If storage blocked, fall back to ephemeral id
      return 'guest_' + Math.random().toString(36).slice(2, 10);
    }
  }

  backToPool() {
    this.router.navigate(['/other-ais']);
  }

  switchAvatar(slug: string) {
    const a = this.allAvatars.find((v) => v.slug === slug);
    if (!a) return;
    this.router.navigate(['/avatar', a.slug]);
  }

  private resetSession() {
    this.session++;
    this.answer?.unsubscribe();
    cancelAnimationFrame(this.scrollFrame);
    this.preview?.nativeElement.close();
    this.stopIntro();
    if (this.about) this.about.nativeElement.open = false;
    if (this.isRecording) this.voice.cancelRecording();
    this.isRecording = false;
    this.voice.stopPlayback();
    this.endConversation();
    this.draft = '';
    this.waiting = false;
    this.errorMsg = '';
  }

  watchIntro() {
    const player = this.player?.nativeElement;
    if (!this.introVideo?.url || !player) return;
    this.playbackFailed = false;
    this.voice.stopPlayback();
    this.preview?.nativeElement.showModal();
    player.src = this.introVideo.url;
    // If autoplay is blocked, the native controls are still available.
    void player.play().catch(() => {});
  }

  stopIntro() {
    const player = this.player?.nativeElement;
    if (!player?.hasAttribute('src')) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
  }

  private loadAvatar(slug: string) {
    const next = this.registry.getBySlug(slug);
    if (!next) {
      this.router.navigate(['/other-ais']);
      return;
    }

    if (this.currentAvatarSlug) this.resetSession();
    this.currentAvatarSlug = slug;
    this.isEditMode = false;
    this.showVideoEditor = false;
    document.body.style.overflow = '';
    this.avatar = { ...next, slug };
    this.watchIntroVideo(slug);
    this.responses = [];
    this.singleCopyStates = [];
    this.voiceStatus = '';
    this.isRecording = false;
    this.voiceProcessing = false;
    this.status = this.avatar.requiresAdmin && !this.isAdmin ? 'Admin-only avatar.' : '';

    const pending = sessionStorage.getItem('pendingPrompt');
    if (pending && this.isLoggedIn) {
      this.draft = pending;
      sessionStorage.removeItem('pendingPrompt');
    }
  }

  toggleEditMode(): void {
    if (!this.isAdmin) return;
    this.isEditMode = !this.isEditMode;
    if (!this.isEditMode) {
      this.showVideoEditor = false;
      document.body.style.overflow = '';
    }
  }

  private watchIntroVideo(slug: string): void {
    this.introVideoSub?.unsubscribe();
    this.introVideo = null;
    this.introVideoSub = this.afs
      .doc<AvatarIntroVideo>(`avatar_intro_videos/${slug}`)
      .valueChanges()
      .subscribe({
        next: (video) => {
          if (video?.url !== this.introVideo?.url) this.preview?.nativeElement.close();
          this.introVideo = video || null;
        },
        error: () => {
          this.introVideo = null;
        },
      });
  }

  openVideoEditor(): void {
    if (!this.isAdmin || !this.isEditMode) return;
    this.videoTitle = this.introVideo?.title || `Meet ${this.avatar.name}`;
    this.selectedVideoFile = null;
    this.videoError = '';
    this.videoStatus = '';
    this.videoUploadProgress = null;
    this.showVideoEditor = true;
    document.body.style.overflow = 'hidden';
  }

  closeVideoEditor(): void {
    if (this.isSavingVideo) return;
    this.showVideoEditor = false;
    this.selectedVideoFile = null;
    this.videoError = '';
    this.videoStatus = '';
    this.videoUploadProgress = null;
    document.body.style.overflow = '';
  }

  onIntroVideoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedVideoFile = input.files?.[0] || null;
    this.videoError = '';
    this.videoStatus = this.selectedVideoFile ? `${this.selectedVideoFile.name} is ready to upload.` : '';
  }

  async saveIntroVideo(): Promise<void> {
    if (!this.isAdmin) {
      this.videoError =
        'Your account no longer has permission to manage this video. Refresh the page and sign in again.';
      return;
    }
    if (this.isSavingVideo) {
      this.videoStatus = 'The video is already being uploaded. Please wait for it to finish.';
      return;
    }
    const avatarSlug = this.currentAvatarSlug || this.avatar?.slug || '';
    if (!avatarSlug) {
      this.videoError = 'This avatar could not be identified. Refresh the page and try again.';
      return;
    }
    const title = this.videoTitle.trim();
    const file = this.selectedVideoFile;
    if (!title) {
      this.videoError = 'Add a clear title for the introduction.';
      return;
    }
    if (!this.introVideo && !file) {
      this.videoError = 'Choose a video file to upload.';
      return;
    }
    if (file && !file.type.startsWith('video/')) {
      this.videoError = 'Choose a valid video file.';
      return;
    }
    if (file && file.size === 0) {
      this.videoError = 'The selected video file is empty. Choose a different file.';
      return;
    }
    if (file && file.size >= 2 * 1024 * 1024 * 1024) {
      this.videoError = 'The selected video must be smaller than 2 GB.';
      return;
    }

    this.isSavingVideo = true;
    this.videoError = '';
    this.videoStatus = file ? 'Starting upload…' : 'Saving changes…';
    let progressSub: Subscription | undefined;
    let newStoragePath = '';
    let uploadCompleted = false;
    let savedSuccessfully = false;
    try {
      const now = Date.now();
      const video: AvatarIntroVideo = this.introVideo
        ? { ...this.introVideo, title }
        : {
            title,
            url: '',
            storagePath: '',
            fileName: '',
            contentType: '',
            size: 0,
          };

      if (file) {
        const safeName = this.safeVideoFileName(file.name);
        newStoragePath = `avatarIntroVideos/${avatarSlug}/${now}-${safeName}`;
        const storageRef = this.storage.ref(newStoragePath);
        const task = this.storage.upload(newStoragePath, file, {
          contentType: file.type,
          customMetadata: {
            avatarSlug,
            uploadedBy: this.auth.currentUser?.uid || '',
            originalName: file.name,
          },
        });
        progressSub = task.percentageChanges().subscribe((progress) => {
          this.videoUploadProgress = Math.round(progress || 0);
          this.videoStatus = `Uploading ${file.name}: ${this.videoUploadProgress}%`;
        });
        // Waiting on the upload task itself is deterministic. snapshotChanges()
        // can remain open in some AngularFire/browser combinations after 100%.
        await task;
        uploadCompleted = true;
        this.videoStatus = 'Upload complete. Saving the video details…';
        video.url = await lastValueFrom(storageRef.getDownloadURL());
        video.storagePath = newStoragePath;
        video.fileName = file.name;
        video.contentType = file.type;
        video.size = file.size;
      }

      const oldStoragePath = this.introVideo?.storagePath || '';
      const userId = this.auth.currentUser?.uid || '';
      await this.afs.doc(`avatar_intro_videos/${avatarSlug}`).set(
        {
          ...video,
          ...(this.introVideo
            ? {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedBy: userId,
              }
            : {
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                createdBy: userId,
              }),
        },
        { merge: true },
      );
      if (file && oldStoragePath && oldStoragePath !== newStoragePath) {
        await this.deleteStoredVideo(oldStoragePath);
      }
      savedSuccessfully = true;
      this.videoStatus = 'Video saved.';
    } catch (error) {
      console.error('Could not save avatar introduction video', error);
      const code = (error as any)?.code || '';
      this.videoError =
        code === 'storage/unauthorized'
          ? 'Firebase Storage denied this upload. The video storage rules need to be deployed.'
          : 'Could not save this video. Please try again.';
      // Only clean up when Storage confirmed that a file was created. A denied
      // upload has nothing to delete and would otherwise create a second 403.
      if (newStoragePath && uploadCompleted) await this.deleteStoredVideo(newStoragePath);
    } finally {
      progressSub?.unsubscribe();
      this.isSavingVideo = false;
      this.videoUploadProgress = null;
      if (savedSuccessfully) this.closeVideoEditor();
    }
  }

  async deleteIntroVideo(): Promise<void> {
    const avatarSlug = this.currentAvatarSlug || this.avatar?.slug || '';
    if (!this.isAdmin || !this.introVideo || !avatarSlug || this.isDeletingVideo) return;
    if (!window.confirm(`Delete the introduction video for ${this.avatar.name}?`)) return;
    this.isDeletingVideo = true;
    try {
      const storagePath = this.introVideo.storagePath;
      await this.afs.doc(`avatar_intro_videos/${avatarSlug}`).delete();
      if (storagePath) await this.deleteStoredVideo(storagePath);
      this.closeVideoEditor();
    } catch (error) {
      console.error('Could not delete avatar introduction video', error);
      this.videoError = 'Could not delete this video. Please try again.';
    } finally {
      this.isDeletingVideo = false;
    }
  }

  private async deleteStoredVideo(path: string): Promise<void> {
    try {
      await lastValueFrom(this.storage.ref(path).delete());
    } catch (error) {
      console.warn('Could not delete stored avatar video', error);
    }
  }

  private safeVideoFileName(fileName: string): string {
    return (
      fileName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '') || 'intro-video.mp4'
    );
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent) {
    if (
      event.key !== '/' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      this.showVideoEditor ||
      this.preview?.nativeElement.open ||
      (event.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]')
    )
      return;
    event.preventDefault();
    this.promptInput?.nativeElement.focus();
  }

  private followChat(force = false) {
    const list = this.messages?.nativeElement;
    if (!force && list && list.scrollHeight - list.clientHeight - list.scrollTop > 75) return;
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => {
      const el = this.messages?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  copySingleMessage(text: string, idx: number): void {
    const states = this.singleCopyStates;
    this.box
      .copy(stripLibraryTags(text))
      .then(() => {
        states[idx] = 'Copied!';
        setTimeout(() => (states[idx] = 'Copy'), 2000);
      })
      .catch(() => {});
  }

  quickPromptFill(text: string) {
    this.draft = text;
    this.promptInput?.nativeElement.focus();
  }

  sendOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.submitPrompt();
  }

  async submitPrompt() {
    if (!this.draft.trim() || this.waiting || this.isRecording || this.voiceProcessing) return;
    const prompt = this.draft.trim();
    this.draft = '';
    await this.sendPrompt(prompt);
  }

  private async sendPrompt(value: string) {
    const prompt = value.trim();
    if (!prompt || this.waiting || (this.avatar.requiresAdmin && !this.isAdmin)) return;
    const session = this.session;
    this.waiting = true;
    this.errorMsg = this.voiceStatus = '';
    const reply: DisplayMessage = { type: 'RESPONSE', text: '', loading: true };
    this.responses.push({ type: 'PROMPT', text: prompt }, reply);
    this.followChat(true);
    const fail = () => {
      if (session !== this.session) return;
      this.waiting = false;
      this.responses.pop();
      if (!this.draft) {
        this.responses.pop();
        this.draft = prompt;
      }
      this.errorMsg = 'otherAis.chat.status.error';
    };
    // Resolve the current identity at send time, even after a direct page load.
    const avatar = this.registry.getBySlug(this.currentAvatarSlug);
    if (!avatar?.collectionPath) return fail();
    const ref = this.afs.doc(avatar.collectionPath + this.afs.createId()) as AngularFirestoreDocument<any>;
    try {
      await ref.set({
        prompt,
        actorId: this.actorId,
        actorType: this.actorType,
        createdAt: new Date(),
        // Library citations are shown here as numbered links with a list below.
        clientFeatures: ['library-chips'],
      });
    } catch {
      return fail();
    }
    if (session !== this.session) return;
    this.answer = ref
      .valueChanges()
      .pipe(
        timeout({ each: 90000 }),
        takeWhile((item) => !['COMPLETED', 'ERRORED'].includes(item?.status?.state), true),
      )
      .subscribe({
        next: (item) => {
          const state = item?.status?.state;
          if (state === 'ERRORED') return fail();
          if (state === 'COMPLETED') {
            reply.librarySources = sanitizeLibrarySources(item?.librarySources);
          }
          if (item?.response && (item.response !== reply.text || state === 'COMPLETED')) {
            reply.loading = false;
            reply.text = item.response;
            reply.html = this.formatReply(reply);
            this.followChat();
          }
          if (state === 'COMPLETED') {
            if (!reply.text) return fail();
            this.waiting = false;
            this.speakAnswer(reply);
          }
        },
        error: fail,
      });
  }

  private speakAnswer(msg: DisplayMessage) {
    if (!this.autoSpeak || this.preview?.nativeElement.open) {
      if (this.conversationMode) {
        this.voiceStatus = 'Listening…';
        setTimeout(() => this.beginConversationListening().catch(() => {}), 250);
      }
      return;
    }

    if (this.conversationMode) {
      this.voiceStatus = 'Speaking…';
    }

    const speechPayload = this.prepareSpeechText(msg.text);
    this.voice
      .playText(speechPayload, { languageCode: this.voiceLanguage })
      .then(() => {
        this.lastAssistantSpeechText = speechPayload;
        this.lastAssistantSpeechTextNormalized = this.normalizeForComparison(speechPayload);
        this.handleSpeechCompletion();
      })
      .catch(() => {
        this.lastAssistantSpeechText = speechPayload;
        this.lastAssistantSpeechTextNormalized = this.normalizeForComparison(speechPayload);
        this.handleSpeechCompletion();
      });
  }

  private handleSpeechCompletion(): void {
    if (this.conversationMode && !this.suppressNextAutoListen) {
      this.voiceStatus = 'Listening…';
      setTimeout(() => this.beginConversationListening().catch(() => {}), 250);
    }
    this.suppressNextAutoListen = false;
  }

  async toggleVoiceRecording(): Promise<void> {
    // Keep voice features behind sign-in for now (easy to open later)
    if (!this.isLoggedIn) {
      this.goToLogin();
      return;
    }

    if (!this.voice.supportsRecording) {
      this.voiceStatus = 'Voice chat is not supported in this browser yet.';
      return;
    }

    if (this.conversationMode) {
      this.endConversation('Voice conversation paused.');
      return;
    }

    if (this.voiceProcessing) return;

    if (!this.isRecording) {
      try {
        this.suppressNextAutoListen = this.conversationMode;
        this.voice.stopPlayback();
        const session = this.session;
        await this.voice.startRecording();
        if (session !== this.session) {
          this.voice.cancelRecording();
          return;
        }
        this.isRecording = true;
        this.voiceStatus = 'Listening… tap again to send.';
      } catch (err: any) {
        this.voiceStatus = err?.message || 'Microphone access was blocked. Please allow it.';
        this.voice.cancelRecording();
        this.isRecording = false;
      }
      return;
    }

    await this.finishVoiceRecording();
  }

  private async finishVoiceRecording(autoTriggered = false): Promise<void> {
    const session = this.session;
    this.clearConversationTimer();
    this.isRecording = false;
    this.voiceProcessing = true;
    this.voiceStatus = autoTriggered ? 'Processing…' : 'Transcribing…';

    try {
      const recording = await this.voice.stopRecording();
      if (!recording) {
        if (this.conversationMode) {
          this.voiceStatus = 'Didn’t catch that. Listening…';
          setTimeout(() => this.beginConversationListening().catch(() => {}), 600);
        } else {
          this.voiceStatus = 'No audio captured. Try again.';
        }
        return;
      }

      if (recording.durationMs < 400) {
        if (this.conversationMode) {
          this.voiceStatus = 'Too short. Listening…';
          setTimeout(() => this.beginConversationListening().catch(() => {}), 600);
        } else {
          this.voiceStatus = 'Audio was too short. Try again.';
        }
        return;
      }

      const transcriptRaw = await this.voice.transcribeRecording(
        recording.base64,
        recording.mimeType,
        this.voiceLanguage,
      );
      if (session !== this.session) return;
      const transcript = this.prepareSpeechText(transcriptRaw);

      if (!transcript) {
        if (this.conversationMode) {
          this.voiceStatus = 'I did not catch that. Listening…';
          setTimeout(() => this.beginConversationListening().catch(() => {}), 600);
        } else {
          this.voiceStatus = 'I did not catch any words. Try again.';
        }
        return;
      }

      this.voiceStatus = this.conversationMode ? 'Waiting for response…' : '';
      await this.sendPrompt(transcript);
    } catch (err: any) {
      this.voiceStatus = 'Something went wrong. Listening…';
      if (this.conversationMode) {
        setTimeout(() => this.beginConversationListening().catch(() => {}), 1200);
      }
    } finally {
      this.voiceProcessing = false;
      if (!this.conversationMode) this.suppressNextAutoListen = false;
    }
  }

  toggleAutoSpeak(): void {
    this.autoSpeak = !this.autoSpeak;
    if (!this.autoSpeak) {
      this.voice.stopPlayback();
      if (this.conversationMode) {
        this.endConversation('Conversation requires voice playback.');
      }
    }
  }

  async toggleConversationMode(): Promise<void> {
    // Keep behind sign-in for now
    if (this.conversationMode) {
      this.endConversation('Conversation ended.');
      return;
    }

    if (!this.isLoggedIn) {
      this.goToLogin();
      return;
    }

    if (!this.voice.supportsRecording) {
      this.voiceStatus = 'Voice chat is not supported in this browser yet.';
      return;
    }

    if (this.voiceProcessing) return;

    this.conversationMode = true;
    this.autoSpeakBeforeConversation = this.autoSpeak;
    this.autoSpeak = true;
    this.voiceStatus = 'Listening…';

    try {
      await this.beginConversationListening();
    } catch (err: any) {
      this.voiceStatus = err?.message || 'Could not access the microphone. Conversation stopped.';
      this.endConversation();
    }
  }

  private async beginConversationListening(): Promise<void> {
    if (!this.conversationMode) return;
    if (this.voiceProcessing || this.isRecording) return;

    try {
      this.suppressNextAutoListen = true;
      this.voice.stopPlayback();
      await this.voice.startRecording();
      this.isRecording = true;
      this.voiceStatus = 'Listening…';
      this.clearConversationTimer();
      this.conversationTimeoutHandle = window.setTimeout(() => {
        this.voiceStatus = 'Processing…';
        this.finishVoiceRecording(true).catch(() => {});
      }, this.maxConversationRecordingMs);
    } catch (err: any) {
      this.endConversation('Microphone access blocked. Conversation stopped.');
      throw err;
    }
  }

  private clearConversationTimer(): void {
    if (this.conversationTimeoutHandle) {
      clearTimeout(this.conversationTimeoutHandle);
      this.conversationTimeoutHandle = undefined;
    }
  }

  private endConversation(message?: string): void {
    this.clearConversationTimer();
    if (!this.conversationMode) {
      if (message !== undefined) this.voiceStatus = message;
      this.lastAssistantSpeechText = '';
      return;
    }

    this.conversationMode = false;
    this.voiceProcessing = false;
    if (this.isRecording) this.voice.cancelRecording();
    this.isRecording = false;
    this.voice.stopPlayback();
    if (this.autoSpeakBeforeConversation !== null) {
      this.autoSpeak = this.autoSpeakBeforeConversation;
      this.autoSpeakBeforeConversation = null;
    }
    if (message !== undefined) {
      this.voiceStatus = message;
    } else if (!this.autoSpeak) {
      this.voiceStatus = '';
    }
    this.suppressNextAutoListen = false;
    this.lastAssistantSpeechText = '';
    this.lastAssistantSpeechTextNormalized = '';
  }

  /** The reply as HTML, with its library citations as numbered links. */
  private formatReply(msg: DisplayMessage): string {
    const citations = protectLibraryCitations(msg.text, msg.librarySources);
    return citations.restore(this.chat.formatText(citations.text));
  }

  private prepareSpeechText(text: string): string {
    if (!text) return '';
    let cleaned = stripLibraryTags(text)
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
      .replace(/[*_`~]+/g, '')
      .replace(/\s*[-•]\s+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return cleaned;
  }

  private normalizeForComparison(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isLikelyEcho(transcript: string): boolean {
    const normTranscript = this.normalizeForComparison(transcript);
    if (!normTranscript || !this.lastAssistantSpeechTextNormalized) return false;

    const normLast = this.lastAssistantSpeechTextNormalized;
    if (normLast.includes(normTranscript) || normTranscript.includes(normLast)) {
      return true;
    }

    const transcriptWords = new Set(normTranscript.split(' '));
    const lastWords = new Set(normLast.split(' '));
    if (transcriptWords.size === 0 || lastWords.size === 0) return false;

    let overlap = 0;
    transcriptWords.forEach((word) => {
      if (lastWords.has(word)) overlap++;
    });

    const overlapRatio = overlap / Math.min(transcriptWords.size, lastWords.size);
    const lengthRatio =
      Math.abs(normTranscript.length - normLast.length) / Math.max(normTranscript.length, normLast.length);

    return overlapRatio >= 0.8 && lengthRatio <= 0.2;
  }

  get isLoggedIn(): boolean {
    return !!this.auth?.currentUser?.email;
  }

  public goToLogin() {
    const redirectTo = this.router.url;
    this.auth.setRedirectUrl(redirectTo);
    sessionStorage.setItem('redirectTo', redirectTo);
    this.router.navigate(['/login'], { queryParams: { redirectTo } });
  }
}
