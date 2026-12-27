import { AfterViewInit, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, isDevMode, NgZone, OnDestroy, signal, untracked, viewChild, ViewEncapsulation } from '@angular/core';
import { AngularFirestore } from '@angular/fire/compat/firestore';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import firebase from 'firebase/compat/app';
import { firstValueFrom, Subscription } from 'rxjs';
import { filter, take, timeout } from 'rxjs/operators';
import { environment } from 'environments/environments';
import { Solution } from 'src/app/models/solution';
import { AuthService } from 'src/app/services/auth.service';
import { LanguageService } from 'src/app/services/language.service';
import { SolutionService } from 'src/app/services/solution.service';
import { isPlatformAdminUser, isSolutionAdmin, isSolutionOwner, normalizeSolutionEmail } from 'src/app/utils/solution-ownership';
import { Board, Me } from './board/board';
import { DARK, LIGHT, personColor } from './board/color';
import { Editor } from './board/edit';
import { blob, picture, area, shrink } from './board/files';
import { Input } from './board/input';
import { Live, Reaction } from './board/live';
import { randomId } from './board/model';
import { Stage } from './board/stage';
import { Meta, Sync } from './board/sync';
import { TemplateKey } from './board/templates';
import { WbHead } from './ui/head.component';
import { WbIcon } from './ui/icon.component';
import { WbMap } from './ui/map.component';
import { WbPanels } from './ui/panels.component';
import { Room } from './ui/room';
import { WbStyle } from './ui/style.component';
import { WbTalk } from './ui/talk.component';
import { WbTools } from './ui/tools.component';

interface Float extends Reaction { id: number; left: number; top: number }
/** The whiteboard page: a shared board for a project team, saved as it is drawn. */
@Component({
  selector: 'app-whiteboard', standalone: true, imports: [RouterLink, WbHead, WbTools, WbStyle, WbMap, WbPanels, WbTalk, WbIcon], providers: [Room], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  templateUrl: './whiteboard.component.html', styleUrl: './whiteboard.component.css',
})
export class WhiteboardComponent implements AfterViewInit, OnDestroy {
  protected readonly room = inject(Room); protected readonly w = this.room.w;
  private readonly auth = inject(AuthService); private readonly solutions = inject(SolutionService); private readonly route = inject(ActivatedRoute); private readonly afs = inject(AngularFirestore); private readonly storage = inject(AngularFireStorage); private readonly language = inject(LanguageService); private readonly zone = inject(NgZone); private readonly tab = inject(Title);
  private readonly stageEl = viewChild.required<ElementRef<HTMLElement>>('stage'); private readonly style = viewChild(WbStyle); private readonly map = viewChild(WbMap); private readonly talk = viewChild(WbTalk);
  protected readonly dev = isDevMode(); protected readonly started = signal(false); protected readonly missing = signal(false); protected readonly floats = signal<Float[]>([]); protected readonly starters: TemplateKey[] = ['path', 'brainstorm', 'causes'];
  protected readonly show = computed(() => { this.room.tick(); const p = this.started() ? this.room.board.presenting : null; return p ? { i: p.i + 1, n: p.frames.length } : null; });
  protected readonly empty = computed(() => { this.room.tick(); return this.started() && this.room.ready() && this.room.canEdit() && !this.room.board.store.els.size && !this.room.board.work.size && this.room.board.tool === 'select' && !this.room.panel(); });
  /** Says what is selected, for people who cannot see it. */
  protected readonly spoken = computed(() => { this.room.tick(); if (!this.started()) return ''; const b = this.room.board, s = b.selected, w = this.w(); return !s.length ? '' : s.length > 1 ? this.room.fill(w.selected, { n: s.length }) : `${w.kinds[s[0].k] ?? ''}${s[0].t ? ': ' + s[0].t : ''}`; });
  private readonly subs = new Subscription(); private editor?: Editor; private readonly cleanup: (() => void)[] = []; private dead = false; private solution?: Solution; private leader = false; private leaderAsked = ''; private edited = false; private floatId = 0; private liveKey = ''; private rang = 0;

  constructor() {
    effect(() => { const on = this.room.dark(); if (this.started()) untracked(() => { this.room.board.theme = on ? DARK : LIGHT; this.room.board.redraw(); }); });
    effect(() => { const phone = this.room.phone(); if (this.started()) untracked(() => { this.room.board.insets = phone ? { t: 64, r: 10, b: 76, l: 10 } : { t: 74, r: 20, b: 20, l: 78 }; }); });
  }

  ngAfterViewInit(): void {
    this.room.solutionId = this.route.snapshot.paramMap.get('id') ?? ''; this.room.lang.set(this.language.currentLanguage === 'fr' ? 'fr' : 'en');
    this.subs.add(this.language.languageChanges$.subscribe((e) => this.room.lang.set(e.lang === 'fr' ? 'fr' : 'en')));
    // Same choice of light or dark as the rest of the site: what the person picked, or else what their device prefers.
    const root = document.documentElement; let pick: string | null = null; try { pick = localStorage.getItem('theme'); } catch { /* then the device decides */ } root.classList.toggle('dark', pick ? pick === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    const dark = (): void => this.room.dark.set(root.classList.contains('dark')), seen = new MutationObserver(dark); seen.observe(root, { attributes: true, attributeFilter: ['class'] }); dark(); this.cleanup.push(() => seen.disconnect());
    const phone = matchMedia('(max-width: 719px)'), size = (): void => this.room.phone.set(phone.matches); phone.addEventListener('change', size); size(); this.cleanup.push(() => phone.removeEventListener('change', size));
    const title = this.tab.getTitle(); document.body.classList.add('wb-open'); this.cleanup.push(() => { document.body.classList.remove('wb-open'); this.tab.setTitle(title); });
    void this.begin();
  }
  ngOnDestroy(): void {
    this.dead = true; this.subs.unsubscribe(); this.cleanup.forEach((f) => f());
    if (this.started()) { this.room.board.stopEdit(); this.room.live?.stop(); this.room.sync.stop(); this.room.input.destroy(); this.editor?.destroy(); this.room.stage.destroy(); }
  }

  private async begin(): Promise<void> {
    const user = await firstValueFrom(this.auth.user$.pipe(filter((u) => !!u?.uid), take(1), timeout({ first: 20000 }))).catch(() => null);
    if (this.dead) return; if (!user || !this.room.solutionId) { this.missing.set(true); return; }
    const me = this.who(user);
    this.zone.runOutsideAngular(() => this.build(me));
    // The profile can arrive in parts: the name, the picture and the role follow when they are known.
    this.subs.add(this.auth.user$.subscribe((u) => { if (u?.uid !== me.uid) return; const now = this.who(u), b = this.room.board; if (now.name !== b.me.name || now.photo !== b.me.photo) { Object.assign(b.me, { name: now.name, photo: now.photo }); this.room.live?.hello(); this.room.refresh(); } this.access(); }));
    this.subs.add(this.solutions.getSolution(this.room.solutionId).subscribe({ next: (s) => { this.solution = s; if (!s) { this.missing.set(true); return; } this.missing.set(false); this.room.title.set(s.title ?? ''); if (s.title) this.tab.setTitle(`${s.title} · ${this.w().board}`); this.access(); if (this.room.status() === 'loading' && !this.syncing) { this.syncing = true; this.zone.runOutsideAngular(() => this.room.sync.start()); } }, error: () => this.missing.set(true) }));
  }
  private syncing = false;
  private who(u: any): Me { return { uid: u.uid, name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || String(u.email ?? '').split('@')[0] || '?', color: personColor(u.uid), photo: u.profilePicture?.downloadURL }; }
  private build(me: Me): void {
    const host = this.stageEl().nativeElement, r = this.room;
    const board = (r.board = new Board(me, {
      ui: () => r.refresh(), live: () => r.live?.touch(), open: (url) => window.open(url, '_blank', 'noopener,noreferrer'),
      frame: () => { this.editor?.place(); this.style()?.place(); this.talk()?.place(); this.map()?.draw(); },
      comment: (id, at) => this.openTalk(id, at), menu: (at) => r.run(() => { r.flyout.set(null); r.panel.set(null); r.menuAt.set(at); }),
      upload: (f) => this.upload(f), react: (x) => this.float(x),
      note: (key, n, run) => { const w = r.w(), text = r.fill(w.notes[key] ?? key, { n: n ?? 0 }); if (key === 'pasted' && n && run) r.say(text, r.fill(w.asNotes, { n }), run); else if (key === 'noFrames' && r.canEdit()) r.say(text, w.addFrame, () => r.addFrame()); else r.say(text); },
    }));
    board.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; board.theme = r.dark() ? DARK : LIGHT; board.insets = r.phone() ? { t: 64, r: 10, b: 76, l: 10 } : { t: 74, r: 20, b: 20, l: 78 };
    r.stage = new Stage(host, board); this.editor = new Editor(host, board, r.w().editor); r.input = new Input(host, board, r.stage, { help: () => r.run(() => r.open('help')), find: () => r.run(() => r.panel.set('find')), escape: () => { const open = !!(r.panel() || r.flyout() || r.menuAt()); if (open) r.run(() => r.close()); return open; } }); r.input.frameName = r.w().frame;
    const ro = new ResizeObserver(() => r.stage.resize()); ro.observe(host); this.cleanup.push(() => ro.disconnect());
    host.addEventListener('pointerdown', () => { if (r.flyout() || r.menuAt() || (r.panel() && !['comments', 'find'].includes(r.panel()!)) || r.talk()) r.run(() => { r.flyout.set(null); r.menuAt.set(null); if (!['comments', 'find'].includes(r.panel() ?? '')) r.panel.set(null); if (r.talk()) this.talk()?.close(); }); }, true);
    void document.fonts?.ready.then(() => Promise.all(['400 20px LabSans', '600 20px LabSans', '400 20px LabDisplay', '400 20px BoardHand'].map((f) => document.fonts.load(f, 'Aé')))).then(() => { if (!this.dead) board.fontsReady(); }, () => {});
    r.sync = new Sync(this.afs.firestore as unknown as firebase.firestore.Firestore, firebase.firestore.FieldValue, r.solutionId, board, {
      status: (s) => r.run(() => r.status.set(s)), meta: (m) => r.run(() => this.metaArrived(m)), ready: () => this.opened(), edited: () => this.touched(),
    });
    const tick = window.setInterval(() => { if (r.meta().timer?.end) { r.run(() => r.now.set(Date.now())); this.ring(); } }, 500); this.cleanup.push(() => clearInterval(tick));
    // Leaving with work that has not reached the server yet: the browser asks first.
    const leave = (e: BeforeUnloadEvent): void => { if (r.sync.unsaved && !navigator.onLine) e.preventDefault(); }; addEventListener('beforeunload', leave); this.cleanup.push(() => removeEventListener('beforeunload', leave));
    r.run(() => this.started.set(true));
  }

  /* ---- who may do what: the same rules the server applies ---- */
  private access(): void {
    const s = this.solution, u = this.auth.currentUser, r = this.room; if (!s || !this.started()) return;
    const me = { ...u, uid: r.board.me.uid }, mail = normalizeSolutionEmail(u?.email), team = s.teamMemberEmails, boss = isPlatformAdminUser(me) || isSolutionOwner(s, me) || isSolutionAdmin(s, me) || (s.solutionAdminEmails ?? []).includes(mail) || this.leader;
    const edit = boss || !team?.length || (!!mail && team.includes(mail)) || !!r.meta().open;
    if (!edit && s.challengePageId && this.leaderAsked !== s.challengePageId) { this.leaderAsked = s.challengePageId; this.afs.firestore.doc(`challengePages/${s.challengePageId}`).get().then((d) => { const p = d.data() as any; if (p && (p.authorId === me.uid || (p.adminUids ?? []).includes(me.uid) || (p.adminEmails ?? []).includes(mail))) { this.leader = true; this.access(); } }, () => {}); }
    const was = r.board.canEdit; r.board.canEdit = r.board.canComment = edit; r.canEdit.set(edit); r.canManage.set(boss || (!team?.length && edit));
    if (was && !edit) { r.board.stopEdit(false); r.board.setTool('select'); r.board.select([]); } if (edit && r.ready()) { r.sync.restore(); if (!r.meta().key) void this.claim(); } r.refresh();
  }
  private metaArrived(m: Meta): void {
    const r = this.room, was = r.meta(); r.meta.set(m); const b = r.board; b.bg = m.bg ?? 'dots'; b.voting = { on: !!m.vote?.on, max: m.vote?.max ?? 0 };
    if (m.vote?.on && !was.vote?.on && r.ready()) b.setTool('vote'); if (!m.vote?.on && b.tool === 'vote') { b.setTool('select'); if (b.tally().size) r.panel.set('vote'); }
    if (m.timer?.end !== was.timer?.end) r.now.set(Date.now());
    if (m.key && m.key !== this.liveKey) { this.liveKey = m.key; void this.connect(m.key); } this.access(); b.redraw(); r.refresh();
  }
  private async claim(): Promise<void> {
    if (!(await this.room.sync.claim()) || !this.solution?.board || this.room.board.store.els.size) return;
    // Bring a drawing made on the earlier whiteboard along, once.
    try {
      const f = await (await fetch(this.solution.board)).blob(), p = await createImageBitmap(f), c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40); x.drawImage(p, 0, 0, 60, 40);
      const d = x.getImageData(0, 0, 60, 40).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 735) ink++; if (!ink) return;
      const src = await this.upload(f), b = this.room.board; b.add([b.make('image', 0, 0, p.width, p.height, { src, alt: this.room.w().board })], false, false); b.fit('all', 0); this.room.say(this.room.w().notes['imported']);
    } catch (e) { console.warn('Whiteboard: the earlier drawing could not be brought over', e); }
  }
  private async connect(key: string): Promise<void> {
    const api = await import('firebase/database'); if (this.dead) return;
    this.zone.runOutsideAngular(() => {
      this.room.live?.stop(); const r = this.room, db = api.getDatabase(undefined, environment.firebase.databaseURL);
      r.live = new Live(api, db, key, r.board, { people: () => { r.run(() => r.people.set(r.live?.people ?? [])); r.refresh(); }, react: (x) => this.float(x), call: (p) => { if (r.board.presenting) return; r.board.stopEdit(); r.board.following = null; r.board.spotlight = p.id; r.board.redraw(); r.refresh(); } }); r.live.start();
    });
  }
  private opened(): void {
    const r = this.room, b = r.board; r.run(() => r.ready.set(true));
    if (b.store.els.size) b.fit('all', 0); else b.move({ x: -b.size.w / 2, y: -b.size.h / 2, z: 1 });
    this.access(); if (r.meta().vote?.on) b.setTool('vote'); r.refresh();
  }
  private touched(): void { if (this.edited || !this.room.ready()) return; this.edited = true; void this.solutions.markBoardEdited(this.room.solutionId).catch(() => {}); }

  /* ---- small things the board asks for ---- */
  private async upload(f: Blob): Promise<string> {
    const small = await shrink(f), ext = small.type.split('/')[1]?.replace('jpeg', 'jpg') || 'webp', ref = this.storage.ref(`solutions/${this.room.solutionId}/whiteboard/${Date.now().toString(36)}-${randomId(8)}.${ext}`);
    await ref.put(small, { contentType: small.type, cacheControl: 'public, max-age=31536000, immutable' }); return firstValueFrom(ref.getDownloadURL()) as Promise<string>;
  }
  private openTalk(id: string | null, at?: { x: number; y: number; on?: string }): void {
    const b = this.room.board; if (!id && !b.canComment) return; b.openComment = id; b.pendingPin = id ? null : at ?? null; this.room.run(() => { const r = this.room, p = r.panel(); r.close(); if (p === 'comments' && !r.phone()) r.panel.set(p); r.talk.set(id ?? 'new'); }); b.redraw('top');
  }
  private float(x: Reaction): void { const b = this.room.board, p = b.toScreen(x), id = ++this.floatId, left = Math.min(b.size.w - 60, Math.max(20, p.x)), top = Math.min(b.size.h - 60, Math.max(120, p.y)); this.zone.run(() => { this.floats.update((f) => [...f.slice(-24), { ...x, id, left, top }]); setTimeout(() => this.floats.update((f) => f.filter((q) => q.id !== id)), 2600); }); }
  private ring(): void {
    const t = this.room.meta().timer; if (!t?.end || this.rang === t.end) return; const left = t.end - Date.now() - (this.room.live?.offset ?? 0); if (left > 0 || left < -4000) return; this.rang = t.end;
    try { const c = new AudioContext(); [0, 0.22, 0.44].forEach((d, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = [659, 784, 988][i]; o.connect(g).connect(c.destination); g.gain.setValueAtTime(0, c.currentTime + d); g.gain.linearRampToValueAtTime(0.16, c.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d + 0.9); o.start(c.currentTime + d); o.stop(c.currentTime + d + 1); }); setTimeout(() => void c.close(), 2200); } catch { /* no sound, the clock still shows it */ }
  }
  protected readonly menu = computed(() => {
    const at = this.room.menuAt(); if (!at) return null; this.room.tick(); const b = this.room.board, w = this.w(), e = this.room.canEdit(), n = b.sel.size, locked = n > 0 && b.selected.every((x) => x.lock), run = (f: () => void) => () => { this.room.menuAt.set(null); f(); this.room.focus(); };
    const items: ([string, string, () => void] | null)[] = !e ? [] : locked ? [['unlock', w.unlock, run(() => b.lock())]] : n ? [
      ['copy', w.copy, run(() => this.copy())], ['trash', w.cut, run(() => { this.copy(); b.remove(); })], ['plus', w.duplicate, run(() => b.duplicate())], null, ['front', w.front, run(() => b.toFront())], ['order', w.toBack, run(() => b.toBack())], ...(n > 1 ? [['group', b.selected.every((x) => x.g) ? w.ungroup : w.group, run(() => (b.selected.every((x) => x.g) ? b.ungroup() : b.group()))] as [string, string, () => void]] : []), ['lock', w.lock, run(() => b.lock())], null, ['image', w.copyPicture, run(() => void this.copyPicture())], ['trash', w.remove, run(() => b.remove())],
    ] : [['open', w.paste, run(() => void this.paste())], ['select', w.selectAll, run(() => b.selectAll())], null];
    if (!n) { if (e) items.push(['comment', w.commentHere, () => { this.room.menuAt.set(null); this.openTalk(null, b.toBoard(at)); }]); items.push(['fit', w.fit, run(() => b.fit())]); }
    return { items, x: Math.min(at.x, b.size.w - 230), y: Math.min(at.y, Math.max(10, b.size.h - items.length * 37 - 20)) };
  });
  private copy(): void { const c = this.room.board.clipboard(); if (c) void navigator.clipboard?.writeText(c.text || ' ').catch(() => {}); }
  private async paste(): Promise<void> { const b = this.room.board; if (b.hasClip) { b.pasteItems(); return; } try { b.pasteText(await navigator.clipboard.readText()); } catch { /* the browser did not allow it: Ctrl+V still works */ } }
  private async copyPicture(): Promise<void> { const r = this.room, a = area(r.board, 'sel'); if (!a) return; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture(r.board, r.stage, a, 2).then((c) => blob(c)) })]); r.say(r.w().pictureCopied); } catch { r.say(r.w().exportFailed); } }
  /** Pressing a button leaves the keyboard with the board (or with the words being written). */
  protected hold(e: MouseEvent): void { const t = e.target as HTMLElement; if (t.closest('button') && !t.closest('[role="dialog"]')) e.preventDefault(); }
  protected slide(d: number): void { this.room.board.show(this.room.board.presenting!.i + d); this.room.focus(); }
  protected endShow(): void { this.room.board.endShow(); this.room.focus(); }
  protected gather(): void { this.room.live?.gather(); this.room.say(this.w().gathered); }
  protected act(): void { const t = this.room.toast(); this.room.toast.set(null); t?.run?.(); }
}
