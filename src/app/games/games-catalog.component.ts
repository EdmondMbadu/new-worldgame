import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LanguageService } from '../services/language.service';

@Component({
  selector: 'app-games-catalog',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  templateUrl: './games-catalog.component.html',
  styleUrls: ['./games-catalog.component.css'],
})
export class GamesCatalogComponent {
  readonly language = inject(LanguageService);
  readonly languages = this.language.getLanguageOptions();

  // Each game is a separate document. Keep its engine and data off this page.
  readonly games = [
    {
      copy: 'games.lastLight',
      image: '/assets/games/let-there-be-light.webp',
      href: '/games/last-light/',
      multiplayer: false,
    },
    {
      copy: 'games.unmet',
      image: '/assets/games/out-of-100.jpg',
      srcset: '/assets/games/out-of-100-small.jpg 720w, /assets/games/out-of-100.jpg 1200w',
      href: '/unmet/play/',
      multiplayer: true,
    },
  ];
}
