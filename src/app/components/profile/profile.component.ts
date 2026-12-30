import {archiveIds, climateOverview, COLLECTION, ARCHIVE_UID, normalize, publicationPath, Report} from '../../../../functions/src/shared/publications';
import { PublicationCatalog } from '../../services/publication-catalog';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, ElementRef, Input, OnChanges, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, take, timeout } from 'rxjs';
import { communityCover, fallbackCover } from '../../../../functions/src/solution-cover';
import { Solution } from '../../models/solution';
import { User } from '../../models/user';
import { DropZoneModule } from '../../protected/drop-zone.module';
import { AuthService } from '../../services/auth.service';
import { DataService } from '../../services/data.service';
import { SolutionService } from '../../services/solution.service';
import { ChatbotModule } from '../../shared/chatbot.module';
import { NavbarModule } from '../../shared/navbar.module';
import { communityShareUrl, openSolutionShare } from '../../utils/solution-share';
import { ActivityHeatmapComponent } from '../activity-heatmap/activity-heatmap.component';
import { ProfileCoverComponent, defaultLandscape } from './profile-cover.component';
import { ProfileAchievementsComponent } from './profile-achievements.component';
import { FooterComponent } from '../footer/footer.component';

const fields = ['profileCredential', 'profileDescription', 'employement', 'education', 'location'] as const;
type Field = typeof fields[number];
type Details = Record<Field, string>;

function details(user: User): Details {
  return {
    profileCredential: user.profileCredential || '',
    profileDescription: user.profileDescription || '',
    employement: user.employement || '',
    education: user.education || '',
    location: user.location === 'NA' ? '' : user.location || '',
  };
}

function cardFor(solution: Solution, uid: string, report?:Report) {
  const members = Object.values<unknown>(solution.participants || {}).map(member => {
    const email = typeof member === 'string' ? member : (member as { name?: string })?.name;
    return email?.trim().toLowerCase();
  });
  const average = solution.evaluationSummary?.average;
  return {
    solution,
    score: average != null && average !== '' && Number.isFinite(Number(average)) ? Number(average) : null,
    report,
    excerpt:report?.summary?.replace(/\[\[\d+\]\]/g,'') || solution.description,
    byline:report?.names.join(', ') || (solution.solutionId===climateOverview?COLLECTION:''),
    team: report?.names.length ?? new Set(members.filter(Boolean)).size,
    liked: Array.isArray(solution.likes) && solution.likes.includes(uid),
    cover: communityCover(solution),
    search: normalize([solution.title, solution.description, report?.t,report?.au].join(' ')),
  };
}

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule, DropZoneModule,
    NavbarModule, ChatbotModule, FooterComponent, ActivityHeatmapComponent, ProfileAchievementsComponent, ProfileCoverComponent],
})
export class ProfileComponent implements OnInit, OnChanges {
  private readonly catalog=inject(PublicationCatalog);
  private reports: Report[]=[];
  get isArchive(){return this.user.uid===ARCHIVE_UID;}
  readonly reportLink=publicationPath;
  private readonly auth = inject(AuthService);
  private readonly data = inject(DataService);
  private readonly solution = inject(SolutionService);
  private readonly functions = inject(AngularFireFunctions);
  private readonly storage = inject(AngularFireStorage);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private solutionsSubscription?: Subscription;
  private shareDialog?: HTMLDialogElement;
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;

  @Input() member?: User;
  viewer?: User;
  user: User = {};
  hasDetails = false;
  cover = defaultLandscape;
  readonly defaultCover = defaultLandscape;
  coverOpen = false;
  private viewerReady = false;
  private portfolioKey = '';

  name = '';
  initials = '';
  picture = '';
  joined?: Date;
  hovering = false;
  uploading = false;
  saving = false;
  saveError = false;
  notice = '';
  photoError = '';
  draft = details({});
  private original = details({});
  hideLocation = false;
  private wasHidden = false;

  cards: ReturnType<typeof cardFor>[] = [];
  visibleCards = this.cards;
  query = '';
  points = 0;
  loading = true;
  loadFailed = false;
  likeError = '';
  pendingLikes = new Set<string>();
  readonly fallbackCover = fallbackCover;
  readonly facts = [
    { key: 'employement', label: 'work', path: 'M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z M2 12q10 5 20 0 M12 13v3' },
    { key: 'education', label: 'education', path: 'M2 9l10-5 10 5-10 5L2 9Z M6 11v6q6 5 12 0v-6 M22 9v7' },
    { key: 'location', label: 'location', path: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z' },
  ] as const;

  ngOnInit() {
    this.destroyRef.onDestroy(() => this.shareDialog?.close());
    this.auth.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((viewer: User | null) => {
      this.viewer = viewer || undefined;
      this.viewerReady = true;
      this.displayProfile();
    });
  }

  ngOnChanges() {
    if (this.viewerReady) this.displayProfile();
  }

  private displayProfile() {
    const user = this.member || this.viewer;
    if (!user?.uid) {
      this.user = {};
      this.cards = this.visibleCards = [];
      this.solutionsSubscription?.unsubscribe();
      this.portfolioKey = '';
      this.coverOpen = false;
      this.editor?.nativeElement.close();
      return;
    }
    const changed = user.uid !== this.user.uid;
    if (changed || user.profileCoverUrl !== this.user.profileCoverUrl) {
      this.cover = user.profileCoverUrl || defaultLandscape;
    }
    this.hasDetails = !!(user.profileDescription || user.employement || user.education ||
      (user.location && user.location !== 'NA'));
    this.user = user;
    const first = user.firstName?.trim() || '';
    const last = user.lastName?.trim() || '';
    this.name = [first, last].filter(Boolean).join(' ') || user.email?.split('@')[0] || '';
    if(this.isArchive)this.name=COLLECTION;
    this.initials = ((first[0] || '') + (last[0] || '') || this.name.slice(0, 2)).toUpperCase();
    const url = user.profilePicture?.downloadURL || '';
    this.picture = /duma|placeholder|no[-_ ]?photo/i.test(url) ? '' : url;
    const [month, , year] = (user.dateJoined || '').split('-').map(Number);
    this.joined = year && month >= 1 && month <= 12 ? new Date(year, month - 1) : undefined;
    if (changed) {
      this.editor?.nativeElement.close();
      this.coverOpen = false;
      this.lastLight = null;
      if (!this.member) this.loadLastLight();
    }
    const key = JSON.stringify([user.uid, user.email, this.viewer?.uid]);
    if (key !== this.portfolioKey) {
      this.portfolioKey = key;
      this.cards = this.visibleCards = [];
      this.points = 0;
      this.query = '';
      this.loadSolutions();
      if(this.isArchive){
        void this.catalog.catalog().then(({rows})=>{
          if(key!==this.portfolioKey)return;
          this.reports=rows;
          this.cards=this.cards.map(({solution})=>cardFor(solution,this.viewer?.uid||'',this.matchReport(solution)));
          this.filterCards(this.query);
        }).catch(()=>{});
      }
    }
  }

  coverSaved(url: string) {
    this.user = {...this.user, profileCoverUrl: url};
    this.cover = url || defaultLandscape;
    this.notice = 'coverSaved';
  }

  edit(field: Field = 'profileCredential') {
    if (this.member || !this.user.uid) return;
    this.original = details(this.user);
    this.draft = { ...this.original };
    this.wasHidden = this.hideLocation = this.user.location === 'NA';
    this.saveError = false;
    this.notice = '';
    const dialog = this.editor.nativeElement;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('#' + field)?.focus();
  }

  async save() {
    const uid = this.user.uid;
    if (this.member || !uid || this.saving) return;
    const changes: Partial<Details> = {};
    for (const key of fields) {
      if (key === 'location' && this.hideLocation) {
        if (!this.wasHidden) changes.location = 'NA';
      } else if (this.draft[key] !== this.original[key] || (key === 'location' && this.wasHidden)) {
        changes[key] = this.draft[key].trim();
      }
    }
    this.saving = true;
    this.saveError = false;
    try {
      if (Object.keys(changes).length) {
        await this.data.updateProfileDetails(uid, changes);
        if (uid !== this.user.uid) return;
        this.user = { ...this.user, ...changes };
        this.notice = 'saved';
      }
      this.editor.nativeElement.close();
    } catch {
      this.saveError = true;
    } finally {
      this.saving = false;
    }
  }

  async startUpload(files: FileList | null) {
    const file = files?.item(0);
    const user = this.user;
    if (this.member || !user.uid || !file || this.uploading) return;
    this.notice = this.photoError = '';
    this.hovering = false;
    if (!file.type.startsWith('image/')) {
      this.photoError = 'profile.page.imageOnly';
      return;
    }
    if (file.size >= 5000000) {
      this.photoError = 'profile.upload.errors.fileTooLarge';
      return;
    }
    this.uploading = true;
    try {
      const path = 'avatar/' + user.uid + '-' + file.name;
      const upload = await this.storage.upload(path, file);
      const downloadURL = await upload.ref.getDownloadURL();
      if (this.user.uid !== user.uid) return;
      await this.data.uploadPictureToCloudStorage(user, {path, downloadURL, size: String(upload.totalBytes)});
      this.picture = downloadURL;
      this.notice = 'photoSaved';
    } catch {
      this.photoError = 'profile.page.uploadError';
    } finally {
      this.uploading = false;
    }
  }

  private matchReport(item:Solution){
    return this.reports.find(r=>r.i===archiveIds[item.solutionId||'']);
  }
  loadSolutions() {
    this.solutionsSubscription?.unsubscribe();
    this.loading = true;
    this.loadFailed = false;
    if (!this.user.email) {
      this.loading = false;
      return;
    }
    const stream = this.member
      ? this.solution.getMemberProfileSolutions(this.user.email)
      : this.solution.getAuthenticatedUserAllSolutions(this.user.email);
    this.solutionsSubscription = stream
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: solutions => {
          this.cards = solutions.filter(s => s.finished === 'true' &&
            (!this.member || (s.isPrivate === false && s.communityVisibility !== 'private')))
            .map(s => cardFor(s, this.viewer?.uid || '',this.matchReport(s)));
          this.points = this.cards.reduce((sum, card) => sum + (card.score ?? 0), 0);
          this.filterCards(this.query);
          this.loading = false;
        },
        error: () => { this.loading = false; this.loadFailed = true; },
      });
  }

  filterCards(query: string) {
    this.query = query;
    const term = normalize(query);
    this.visibleCards = term ? this.cards.filter(card => card.search.includes(term)) : this.cards;
  }

  async toggleLike(item: Solution) {
    const id = item.solutionId;
    const uid = this.viewer?.uid;
    if (!id || !uid || this.pendingLikes.has(id)) return;
    const likes = Array.isArray(item.likes) ? item.likes : [];
    this.pendingLikes.add(id);
    this.likeError = '';
    try {
      if (likes.includes(uid)) await this.solution.removeLikes({...item, likes: likes.filter(like => like !== uid)});
      else await this.solution.addLikes({...item, likes: [...likes, uid]});
    } catch {
      this.likeError = id;
    } finally {
      this.pendingLikes.delete(id);
    }
  }

  share(item: Solution) {
    if (!item.solutionId || item.isPrivate || item.communityVisibility === 'private') return;
    this.shareDialog = openSolutionShare({
      title: item.title || this.translate.instant('home.community.defaultSolutionTitle'),
      url:this.matchReport(item)?location.origin+publicationPath(this.matchReport(item)!):communityShareUrl('/solution-view',item.solutionId),
      image: communityCover(item),
      french: this.translate.currentLang?.startsWith('fr'),
      onShare: () => void this.solution.addNumShare(item).catch(() => {}),
    });
  }

  lastLight: { name: string; hidden: boolean; best: Record<string, { mission: number; mode: string; variant: number; revision: number; score: number }> } | null = null;
  lastLightRoad = 'standard:0';
  lastLightUnavailable = false;
  get lastLightSummary() {
    const [mode, variant] = this.lastLightRoad.split(':');
    const best = new Map<number, number>();
    for (const r of Object.values(this.lastLight?.best || {})) {
      if (r.revision !== 6 || r.mode !== mode || r.variant !== Number(variant)) continue;
      best.set(r.mission, Math.max(best.get(r.mission) || 0, r.score));
    }
    return { score: [...best.values()].reduce((sum, score) => sum + score, 0), clinics: best.size };
  }
  loadLastLight() {
    const uid = this.user.uid;
    if (!uid) return;
    this.lastLightUnavailable = false;
    this.functions.httpsCallable('getLastLightAccount')({ accountUid: uid })
      .pipe(take(1), timeout(14000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: record => { if (this.user.uid === uid) this.lastLight = record; },
      error: () => { if (this.user.uid === uid) this.lastLightUnavailable = true; },
    });
  }
}
