import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { DirectMessageComponent } from '../direct-message/direct-message.component';
import { ProfileComponent } from '../profile/profile.component';

@Component({
  selector: 'app-user-profile',
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css'],
  standalone: true,
  imports: [ProfileComponent, DirectMessageComponent, RouterLink, TranslateModule],
})
export class UserProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly data = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);
  user?: User;
  viewer?: User;
  unavailable = false;
  dmOpen = false;
  pending = false;
  followError = false;

  ngOnInit() {
    this.auth.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(viewer => this.viewer = viewer);
    this.route.paramMap.pipe(
      map(params => params.get('id')),
      distinctUntilChanged(),
      switchMap(id => {
        this.user = undefined;
        this.unavailable = this.followError = false;
        this.dmOpen = this.route.snapshot.queryParamMap.get('dm') === 'open';
        if (!id) return of(undefined);
        return this.auth.getAUser(id).pipe(
          map(profile => profile ? {...profile, uid: id} : undefined),
          catchError(() => of(undefined)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(user => {
      this.user = user;
      this.unavailable = !user;
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.dmOpen = params.get('dm') === 'open';
    });
  }

  get following(): boolean {
    return !!this.viewer?.uid && !!this.user?.followersArray?.includes(this.viewer.uid);
  }

  async toggleFollow() {
    const id = this.user?.uid;
    if (!id || this.pending || id === this.viewer?.uid) return;
    if (!this.viewer?.uid) return this.login('follow');
    this.pending = true;
    this.followError = false;
    try {
      await this.data.setProfileFollow(this.viewer.uid, id, !this.following);
    } catch {
      if (this.user?.uid === id) this.followError = true;
    } finally {
      this.pending = false;
    }
  }

  message() {
    if (!this.viewer?.uid) return this.login('message');
    this.dmOpen = true;
  }

  private login(intent: string) {
    void this.router.navigate(['/login'], {queryParams: { redirectTo: this.router.url, intent }});
  }
}
