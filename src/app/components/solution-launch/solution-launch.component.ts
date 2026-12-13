import { NavbarModule } from '../../shared/navbar.module';
import { LaunchStudio } from './launch-studio';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, HostListener, inject, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, distinctUntilChanged, forkJoin, map, of, Subject, Subscription, switchMap, take, timer, timeout } from 'rxjs';
import { Solution } from '../../models/solution';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';
import { SolutionService } from '../../services/solution.service';
import { SlpLocationContext } from '../../services/slp-launch-resource.service';
import { SlpLocationService } from '../../services/slp-location.service';
import { openSolutionShare } from '../../utils/solution-share';
import { LaunchIcon, LaunchSky } from './launch-art';
import { LaunchDialog } from './launch-dialog';
import { LaunchNotebook } from './launch-notebook';
import { guides } from './launch-guides';
import { LaunchSearchService, Results, SearchMode, SearchScope } from './launch-search.service';
import { csv, dateKey, deadlinePassed, download, freshEntry, isDue, Lane, lanes, Lead, leadKey, memberLead,
  plain, publicLink, sections, stages, summary, uniqueLeads } from './launch';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LaunchIcon, LaunchSky, LaunchDialog, NavbarModule, LaunchStudio],
  selector: 'app-solution-launch',
  templateUrl: './solution-launch.component.html',
  styleUrls: ['./launch-header.css', './launch-progress.css', './solution-launch.component.css'],
})
export class SolutionLaunchComponent {
  private route = inject(ActivatedRoute);
  private solutions = inject(SolutionService);
  private locations = inject(SlpLocationService);
  private search = inject(LaunchSearchService);
  private destroyRef = inject(DestroyRef);
  auth = inject(AuthService);
  router = inject(Router);
  @ViewChild(LaunchDialog) dialog!: LaunchDialog;
  readonly sections = sections;
  readonly lanes = lanes;
  readonly stages = stages;
  readonly book = new LaunchNotebook();
  readonly leadKey = leadKey;
  readonly deadlinePassed = deadlinePassed;
  lane = this.route.snapshot.data['lane'] as Lane;
  get section() { return sections[this.lane]; }
  id = '';
  user: User | null = null;
  solution?: Solution;
  title = '';
  description = '';
  focus = '';
  showTools = false;
  link = '';
  get canWork() { return !!this.user?.uid && !!this.solution; }
  loading = true;
  saved = false;
  location: SlpLocationContext = {mode: 'global'};
  get place() { return [this.location.city, this.location.country].filter(Boolean).join(', ') || 'Worldwide'; }
  get base() { return this.id ? ['/solution-launch', this.id] : ['/solution-launch']; }
  path(lane: Lane) {
    if (lane === 'publish') return this.base;
    return this.id ? [...this.base, lane] : ['/' + lane];
  }
  private get scope(): SearchScope {
    return {solutionId: this.id, uid: this.user?.uid || '', lane: this.lane, location: this.location};
  }

  results: Results = {leads: [], nextPage: 1, generatedAt: ''};
  starters: Lead[] = [];
  query = '';
  status = '';
  searching = false;
  searchMode: SearchMode = 'find';
  loadingFollowing = false;
  private request?: Subscription;
  people: Lead[] = [];
  memberText = '';
  looking = false;
  memberError = '';
  private directory = new Subject<string>();
  private following: Lead[] = [];
  today = dateKey(new Date());
  notice = '';
  private clearNotice?: ReturnType<typeof setTimeout>;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(q => {
      this.saved = q.get('view') === 'saved';
      this.showTools = false;
      this.query = '';
      this.status = '';
    });
    this.directory.pipe(switchMap(term => {
      this.memberError = '';
      this.people = [];
      this.looking = term.length >= 2;
      if (!this.looking) return of(term ? [] : this.following);
      return timer(180).pipe(switchMap(() => this.auth.searchUsers(term, 12).pipe(timeout({first:12000}))), map(users =>
        users.filter(u => u.uid !== this.user?.uid && u.email !== this.user?.email).map(memberLead)),
        catchError(() => {
          this.memberError = 'Couldn’t reach the member directory. Try searching again.';
          return of([]);
        }));
    }), takeUntilDestroyed()).subscribe(people => { this.people = people; this.looking = false; });

    const project = combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      map(([p, q]) => (p.get('solutionId') || q.get('solutionId') || q.get('sid') || '').trim()),
      distinctUntilChanged());
    combineLatest([project, this.auth.user$.pipe(distinctUntilChanged((a, b) => a?.uid === b?.uid))]).pipe(
      switchMap(([id, user]) => {
        this.loading = true;
        this.dialog?.reset();
        this.request?.unsubscribe();
        this.user = user;
        this.solution = undefined;
        this.link = '';
        this.id = id;
        this.loadingFollowing = false;
        this.following = [];
        this.lookup('');
        this.book.open(user?.uid || '', id);
        if (!id || id.includes('/')) return of(undefined);
        return this.solutions.getSolution(id).pipe(timeout({first:15000}), catchError(() => of(undefined)));
      }), takeUntilDestroyed()
    ).subscribe(solution => {
      const first = this.loading;
      this.loading = false;
      this.solution = solution;
      this.title = this.id ? plain(solution?.title) || 'Untitled solution' : 'Solution Launch';
      this.description = summary(solution);
      this.focus = [plain(solution?.solutionArea) || plain(solution?.category), plain(solution?.sdgs?.[0])]
        .filter(Boolean).join(' · ');
      this.link = publicLink(solution, this.id);
      this.starters = guides(this.lane, solution);
      if (!solution) this.dialog?.reset();
      if (first) {
        this.location = this.locations.resolve(this.id, this.user?.uid || '', solution, this.user?.location);
        this.restore();
        if (this.lane === 'reach' && this.user?.uid) this.loadFollowing(this.user);
      }
    });
    this.destroyRef.onDestroy(() => { this.request?.unsubscribe(); clearTimeout(this.clearNotice); });
  }

  private loadFollowing(user: User) {
    const ids = [...new Set(user.followingArray || [])].filter(uid => uid && uid !== user.uid && !uid.includes('/')).slice(0, 6);
    if (!ids.length) return;
    this.loadingFollowing = true;
    forkJoin(ids.map(uid => this.auth.getAUser(uid).pipe(timeout({first:12000}), take(1), map(u => u && memberLead({...u, uid})),
      catchError(() => of(undefined))))).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(items => {
      if (this.user?.uid !== user.uid) return;
      this.loadingFollowing = false;
      this.following = items.filter((item): item is Lead => !!item);
      if (!this.memberText.trim()) this.people = this.following;
    });
  }
  lookup(term: string) {
    this.memberText = term;
    this.directory.next(term.trim());
  }
  private restore() {
    this.request?.unsubscribe();
    this.searching = false;
    this.results = this.canWork ? this.search.read(this.scope) : {leads: [], generatedAt: '', nextPage: 1};
    if (this.canWork && this.search.pending(this.scope)) this.find('find');
  }
  setLocation(location: SlpLocationContext) {
    this.location = location;
    try { this.locations.save(this.id, this.user?.uid || '', location); }
    catch { this.toast('Using this location for this visit only.'); }
    this.restore();
    this.query = '';
    if (!this.searching) {
      if (this.results.leads.length) this.toast('Showing recent results. Use Refresh to search again.');
      else this.find('find');
    }
  }
  find(mode: SearchMode) {
    if (this.searching || !this.canWork) return;
    this.query = '';
    this.searchMode = mode;
    this.searching = true;
    this.results.message = '';
    this.request = this.search.search(this.scope, mode, this.results).subscribe({
      next: results => { this.results = results; this.searching = false; },
      error: () => {
        this.searching = false;
        this.results.message = 'Search couldn’t finish. Try again in a moment.';
      },
    });
  }
  hide(lead: Lead) {
    try {
      this.search.dismiss(this.scope, lead.id);
      this.results.leads = this.results.leads.filter(l => l.id !== lead.id);
      this.dialog.reset();
    } catch { this.dialog.warning = 'Couldn’t hide this result. Allow browser storage and try again.'; }
  }
  get entries() { return this.book.data.entries; }
  get due() { return this.entries.filter(e => isDue(e, this.today)); }
  get list(): Lead[] {
    let leads: Lead[];
    if (this.saved) {
      leads = this.entries.filter(e => !this.status ||
        (this.status === 'due' ? isDue(e, this.today) : e.stage === this.status)).map(e => e.lead);
    } else {
      const matches = [...this.results.leads].sort((a, b) =>
        Number(deadlinePassed(a.deadline, this.today)) - Number(deadlinePassed(b.deadline, this.today)));
      leads = uniqueLeads([...matches, ...this.starters]);
    }
    const term = this.query.trim().toLowerCase();
    return term ? leads.filter(l => [l.name, l.kind, l.why, l.location, l.eligibility, l.email,
      sections[l.lane].label, this.entry(l)?.notes].join(' ').toLowerCase().includes(term)) : leads;
  }
  entry(lead: Lead) { return this.book.find(lead); }
  toggle(lead: Lead) {
    const item = this.entry(lead);
    if (item) {
      if (item.stage !== 'Saved' || item.draft || item.notes || item.followUp || lead.source === 'manual') {
        this.dialog.confirmRemove(item);
      } else if (this.book.remove(item)) this.toast('Removed from Saved');
    } else if (this.book.save(freshEntry(lead))) this.toast('Saved to your list on this device');
  }
  exportList() { download('solution-launch.csv', csv(this.entries), 'text/csv'); }
  initials(name: string) {
    return name.split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase() || 'G';
  }
  share() {
    if (this.link) openSolutionShare({title: this.title, url: this.link, dark: document.documentElement.classList.contains('dark')});
  }
  toast(text: string) {
    this.notice = text;
    clearTimeout(this.clearNotice);
    this.clearNotice = setTimeout(() => this.notice = '', 3000);
  }
  @HostListener('window:focus') refreshDate() { this.today = dateKey(new Date()); }
  @HostListener('window:storage', ['$event']) onStorage(event: StorageEvent) { this.book.onStorage(event); }
}
