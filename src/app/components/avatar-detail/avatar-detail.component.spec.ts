import { AvatarRegistryService } from '../../services/avatar-registry.service';
import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideRouter, RouterModule } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { of, Subject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ChatBotService } from '../../services/chat-bot.service';
import { BoxService } from '../../services/box.service';
import { VoiceService } from '../../services/voice.service';
import { AvatarDetailComponent } from './avatar-detail.component';

describe('Guide conversation', () => {
  let harness: RouterTestingHarness;
  let page: AvatarDetailComponent;
  let updates: Subject<any>;
  let write: jasmine.Spy;
  beforeEach(async () => {
    updates = new Subject();
    write = jasmine.createSpy().and.resolveTo();
    const store = {
      createId: () => 'chat',
      doc: (path: string) =>
        path.startsWith('avatar_intro_videos/')
          ? {
              valueChanges: () =>
                of(
                  path.endsWith('albert-einstein')
                    ? { title: 'Meet Einstein', url: 'data:video/mp4;base64,' }
                    : undefined,
                ),
            }
          : { set: write, valueChanges: () => updates },
    };
    TestBed.configureTestingModule({
      declarations: [AvatarDetailComponent],
      imports: [CommonModule, FormsModule, RouterModule, TranslateModule.forRoot()],
      providers: [provideRouter([{ path: 'avatar/:slug', component: AvatarDetailComponent }])],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideComponent(AvatarDetailComponent, {
      set: {
        providers: [
          AvatarRegistryService,
          { provide: AngularFirestore, useValue: store },
          { provide: AngularFireStorage, useValue: {} },
          { provide: AuthService, useValue: { currentUser: { uid: 'person', email: 'user@example.com' } } },
          { provide: ChatBotService, useValue: { formatText: (text: string) => text } },
          { provide: BoxService, useValue: {} },
          { provide: VoiceService, useValue: { stopPlayback: () => {}, supportsRecording: false } },
        ],
      },
    });
    harness = await RouterTestingHarness.create();
    page = await harness.navigateByUrl('/avatar/albert-einstein', AvatarDetailComponent);
    harness.detectChanges();
  });

  it('only loads the video when requested and releases it on close', () => {
    const root = harness.routeNativeElement!;
    const video = root.querySelector('video')!;
    const dialog = root.querySelector('dialog')!;
    expect(video.hasAttribute('src')).toBeFalse();
    spyOn(video, 'play').and.resolveTo();
    spyOn(video, 'load');
    root.querySelector<HTMLButtonElement>('button.intro')!.click();
    expect(dialog.open).toBeTrue();
    expect(video.play).toHaveBeenCalled();
    dialog.close();
    dialog.dispatchEvent(new Event('close'));
    expect(video.hasAttribute('src')).toBeFalse();
    expect(video.load).toHaveBeenCalled();
  });

  it('prefills a question without sending and renders partial and final updates as one reply', async () => {
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.welcome button')!.click();
    expect(page.draft).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
    await page.submitPrompt();
    updates.next({ response: 'Hello' });
    updates.next({ response: 'Hello world', status: { state: 'COMPLETED' } });
    expect(page.responses.length).toBe(2);
    expect(page.responses[1].text).toBe('Hello world');
    expect(page.waiting).toBeFalse();
  });

  it('detaches the previous conversation and hides the player action for a guide without an intro', async () => {
    page.draft = 'A question';
    await page.submitPrompt();
    await harness.navigateByUrl('/avatar/marie-curie', AvatarDetailComponent);
    updates.next({ response: 'Late reply', status: { state: 'COMPLETED' } });
    expect(page.avatar.name).toBe('Marie Curie');
    expect(page.responses).toEqual([]);
    expect(page.waiting).toBeFalse();
    expect(harness.routeNativeElement!.querySelector('button.intro')).toBeNull();
  });

  it('restores a question after a failed send', async () => {
    write.and.rejectWith(new Error('offline'));
    page.draft = 'How does this work?';
    await page.submitPrompt();
    expect(page.draft).toBe('How does this work?');
    expect(page.waiting).toBeFalse();
  });
});
