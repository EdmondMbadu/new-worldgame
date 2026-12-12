import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../services/auth.service';
import { NavbarModule } from '../../shared/navbar.module';
import { FooterComponent } from '../footer/footer.component';

const topics = ['all', 'start', 'research', 'design', 'community'] as const;
type Topic = typeof topics[number];

const guides = [
  { id: 'howToUse', topic: 'start', path: '/blogs/instructions',
    image: '/assets/img/community/valley-800.webp' },
  { id: 'about', topic: 'start', path: '/overview',
    image: '/assets/img/world-game-presentation.jpeg' },
  { id: 'solutionTour', topic: 'start', path: '/blogs/nwg-solution-tour',
    image: '/assets/img/landing-alternative/small-team-768.jpg' },
  { id: 'solutionLibraries', topic: 'research', path: '/solutions',
    image: '/assets/img/community/education.webp' },
  { id: 'stateOfWorld', topic: 'research', path: '/blogs/state-of-world',
    image: '/assets/img/community/climate.webp' },
  { id: 'stepsTour', topic: 'design', path: '/blogs/nwg-steps',
    image: '/assets/img/sofia-agent.png' },
  { id: 'nwgAi', topic: 'design', path: '/blogs/nwg-ai',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fnwg-ai.png?alt=media&token=1a07d326-b9df-46e8-a0f8-a087b0809b11' },
  { id: 'askBucky', topic: 'design', path: '/blogs/ask-bucky',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fask-bucky-prompts.png?alt=media&token=5dfbbbc8-4f5f-4291-b897-f59b375fb03e' },
  { id: 'customGpt', topic: 'design', path: '/blogs/custom-storyboard',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fstory-1.png?alt=media&token=74f68956-b57f-4541-9cf6-e02fecb80608' },
  { id: 'globalStats', topic: 'research', path: '/blogs/global-statistical-tools',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fglobal-statistical-data.png?alt=media&token=20d8598d-74d2-4062-9741-e3a4b0be21b' },
  { id: 'samplePreferred', topic: 'research', path: '/blogs/sample-preferred-states',
    image: '/assets/img/community/energy.webp' },
  { id: 'primer', topic: 'start', path: '/primer',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/blogs%2Fdesign-science-primer.png?alt=media' },
  { id: 'worldGame', topic: 'start', path: '/blogs/worldgame-packet',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/blogs%2Fworldgame-packet.png?alt=media' },
  { id: 'evaluator', topic: 'community', path: '/evaluators',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fevaluator.png?alt=media&token=84a50cac-6d8d-49a3-b146-fe0968f83fc5' },
  { id: 'tournament', topic: 'community', path: '/blogs/tournament',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fglobal-lab-un.JPEG?alt=media&token=f9322408-b6ee-4b80-b83f-65a5aa3d092d' },
  { id: 'backgroundVideos', topic: 'community', path: 'https://www.youtube.com/@globalsolutionslab6445/videos',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/others%2Fbackground-videos.png?alt=media&token=06b311b9-a35d-426e-84d8-814037178300' },
  { id: 'news', topic: 'community', path: '/nwg-news',
    image: 'https://firebasestorage.googleapis.com/v0/b/new-worldgame.appspot.com/o/news-anchor%2Fnewworld-news.png?alt=media&token=a011df9a-8877-4d8d-a0b3-2dddf8dc4e6b' },
] as const;

interface Manual {
  title: string;
  subtitle: string;
  search: string;
  clear: string;
  empty: string;
  startHere: string;
  open: string;
  topics: Record<Topic, string>;
  cards: Record<typeof guides[number]['id'], { title: string; desc: string; cta?: string }>;
}

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

@Component({
  selector: 'app-operating-manual',
  templateUrl: './operating-manual.component.html',
  styleUrl: './operating-manual.component.css',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, RouterLink, NavbarModule, FooterComponent],
})
export class OperatingManualComponent {
  readonly user$ = inject(AuthService).user$;
  private readonly copy = toSignal<Manual>(inject(TranslateService).stream('operatingManual'));
  readonly manual = computed(() => this.copy()?.cards ? this.copy() : undefined);
  readonly topics = topics;
  readonly topic = signal<Topic>('all');
  readonly query = signal('');
  readonly results = computed(() => {
    const manual = this.manual();
    if (!manual?.cards) return [];
    const term = normalize(this.query().trim());
    return guides.filter(guide => {
      if (this.topic() !== 'all' && guide.topic !== this.topic()) return false;
      const { title, desc } = manual.cards[guide.id];
      return !term || normalize(title + ' ' + desc).includes(term);
    });
  });

  reset() {
    this.query.set('');
    this.topic.set('all');
  }

  useFallback(image: HTMLImageElement) {
    const fallback = '/assets/img/community/valley-800.webp';
    if (image.getAttribute('src') !== fallback) image.src = fallback;
    else image.hidden = true;
  }
}
