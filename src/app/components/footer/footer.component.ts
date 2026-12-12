import { Component, inject } from '@angular/core';
import { LanguageService } from 'src/app/services/language.service';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

@Component({
    selector: 'app-footer',
    templateUrl: './footer.component.html',
    styleUrl: './footer.component.css',
    imports: [RouterLink, TranslateModule]
})
export class FooterComponent {
  readonly language = inject(LanguageService);
}
