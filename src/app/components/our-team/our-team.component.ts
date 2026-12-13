import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { AvatarRegistryService } from '../../services/avatar-registry.service';

interface AvatarIntroVideo {
  id: string;
  title: string;
  url: string;
}

@Component({
  selector: 'app-our-team',
  templateUrl: './our-team.component.html',
  styleUrl: './our-team.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class OurTeamComponent {
  private readonly cd = inject(ChangeDetectorRef);
  readonly user = toSignal(inject(AuthService).user$);
  readonly ourTeam = [
    {
      name: 'Medard Gabel',
      key: 'medard',
      profilePicPath:
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/avatar%2FNG73q08IBlW39QiC3CzwTGe6zVo2-medard-jpeg.jpeg?alt=media&token=111999e5-6382-4868-b6df-0db2d06ba419',
      profileUrl: 'https://www.bigpicturesmallworld.com/medard-gabel.shtml',
    },
    {
      name: 'Jim Walker',
      key: 'jim',
      profilePicPath:
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fjim.png?alt=media&token=e576589f-8879-48ad-be93-4c9ce1d1b677',
    },
    {
      name: 'Edmond Mbadu',
      key: 'edmond',
      profilePicPath:
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/avatar%2Flhf54MEukyMpSfk18xVBpWs1FCH3-ed-avatar.png?alt=media&token=cdfaa91c-5e77-4a3c-a49c-8d7b8a2f5a7d',
    },
    {
      name: 'Rain White',
      key: 'rain',
      profilePicPath:
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/team%2Frain-white.jpg?alt=media&token=4534a5d1-3bbc-4727-99ea-edff28e6321b',
    },
    {
      name: 'Baruch Bashan',
      key: 'baruch',
      profilePicPath:
        'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/team%2FBaruch.png?alt=media&token=cdced396-f1be-4e93-9be6-bc1a98923a87',
      contain: true,
    },
  ];

  readonly guides = inject(AvatarRegistryService)
    .getAll()
    .filter((guide) => ['zara', 'arjun', 'sofia', 'li', 'amina', 'elena', 'tane'].includes(guide.guideKey))
    .map((guide) => ({
      ...guide,
      firstName: guide.name?.split(' ')[0],
      portrait: ['arjun', 'sofia', 'tane', 'zara'].includes(guide.guideKey)
        ? '/assets/img/' + guide.guideKey + '-agent-thumb.png'
        : guide.avatarPath,
    }));

  readonly videos = toSignal(
    inject(AngularFirestore)
      .collection<AvatarIntroVideo>('avatar_intro_videos')
      .valueChanges({ idField: 'id' })
      .pipe(
        map((videos) => new Map(videos.map((video) => [video.id, video]))),
        catchError(() => of(new Map<string, AvatarIntroVideo>())),
      ),
  );

  activeGuide = this.guides[0];
  bioIndex = 0;
  playing?: AvatarIntroVideo;
  videoError = false;

  openBio(index: number, dialog: HTMLDialogElement) {
    this.bioIndex = index;
    this.cd.detectChanges();
    dialog.showModal();
  }

  changeBio(direction: number, dialog: HTMLDialogElement) {
    const total = this.ourTeam.length;
    this.bioIndex = (this.bioIndex + direction + total) % total;
    dialog.scrollTop = 0;
  }

  watch(video: AvatarIntroVideo, dialog: HTMLDialogElement) {
    this.playing = video;
    this.videoError = false;
    this.cd.detectChanges();
    dialog.showModal();
  }
}
