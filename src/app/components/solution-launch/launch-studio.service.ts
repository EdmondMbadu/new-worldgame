import { Injectable } from '@angular/core';
import { AngularFirestore, QueryDocumentSnapshot } from '@angular/fire/compat/firestore';
import { map, Observable, ReplaySubject, share, timer } from 'rxjs';
import { Solution } from '../../models/solution';
import { studioMetadata, studioPrefix } from '../playground-steps/studio-metadata';
import { plain } from './launch';

export const newFormats = [
  {id:'executive-summary', title:'Executive summary', purpose:'A short introduction for a new contact.'},
  {id:'funding-sources', title:'Funding report', purpose:'Funding programs, eligibility, deadlines and links.'},
  {id:'funder-brief', title:'Funder brief', purpose:'A case for support to share with a funder.'},
  {id:'article-500', title:'Article · 500 words', purpose:'A short article for a newsletter or publication.'},
  {id:'article-1000', title:'Article · 1,000 words', purpose:'A longer article with room for examples and evidence.'},
  {id:'press-release', title:'Press release', purpose:'An announcement for a newsroom.'},
];

export interface ReportRequest {
  solutionId?: string;
  solutionTitle?: string;
  reportTypeId?: string;
  prompt?: string;
  byline?: string;
  fr?: boolean;
  status?: {state?: string};
  response?: string;
  createdAt?: {toMillis(): number};
  updatedAt?: {toMillis(): number};
  launchOrder?: string;
}

export type HistoryCursor = QueryDocumentSnapshot<ReportRequest>;
export interface Material {
  id: string;
  type: string;
  label: string;
  heading: string;
  time: number;
  byline: string;
  fr: boolean;
  text: string;
  state: 'ready' | 'pending' | 'failed';
  unassigned?: boolean;
  local?: boolean;
}

export function readMaterial(id: string, data: ReportRequest, solutionId: string): Material | null {
  if (data.solutionId && data.solutionId !== solutionId) return null;
  const label = data.prompt?.match(/^Report Type:\s*([^\r\n]{1,90})/im)?.[1]?.trim();
  const type = data.reportTypeId || '';
  const title = newFormats.find(f => f.id === type)?.title || label || type.replace(/-/g,' ') || 'Studio report';
  const text = typeof data.response === 'string' ? data.response.trim() : '';
  const time = data.updatedAt?.toMillis?.() || data.createdAt?.toMillis?.() ||
    Date.parse(data.launchOrder?.slice(studioPrefix(solutionId).length) || '') || 0;
  const failed = data.status?.state === 'ERRORED' || (!text && data.status?.state === 'COMPLETED');
  const overdue = !!time && Date.now() - time > 10 * 60 * 1000;
  return {
    id, type, label:title, time, byline:data.byline || '', fr:!!data.fr, text,
    heading:data.solutionTitle || '', unassigned:!data.solutionId,
    state: failed ? 'failed' : text ? 'ready' : overdue ? 'failed' : 'pending',
  };
}

export function launchSource(solution: Solution) {
  const draft = plain(solution.strategyReview);
  const answers = Object.entries(solution.status || {}).filter(([key]) => /^S[1-4]-[A-Z]/.test(key))
    .map(([, answer]) => plain(answer)).filter(Boolean).join('\n');
  const description = plain(solution.description) || plain(solution.preview) || plain(solution.recruitmentProfile?.challengeDescription);
  if (!draft && !answers && !description) return '';
  return ['Solution Title: ' + plain(solution.title), plain(solution.solutionArea), solution.sdgs?.join(', '),
    description.slice(0, 1200), draft || answers].filter(Boolean).join('\n\n').slice(0,12000);
}

@Injectable({providedIn:'root'})
export class LaunchStudioService {
  private cached?: {uid: string; id: string; items: Observable<Material[]>};
  constructor(private db: AngularFirestore) {}

  private requests(uid: string) {
    return 'users/' + uid + '/report-requests';
  }

  recent(uid: string, id: string) {
    if (this.cached?.uid === uid && this.cached.id === id) return this.cached.items;
    const prefix = studioPrefix(id);
    const items = this.db.collection<ReportRequest>(this.requests(uid), ref =>
      ref.orderBy('launchOrder', 'desc').startAt(prefix + '\uf8ff').endAt(prefix).limit(12)
    ).snapshotChanges().pipe(
      map(changes => changes.map(({payload:{doc}}) => readMaterial(doc.id, doc.data(), id))
        .filter((item): item is Material => !!item && !item.unassigned)),
      // Keep a single subscription while the router switches between launch tools.
      share({connector: () => new ReplaySubject<Material[]>(1), resetOnRefCountZero: () => timer(1500)})
    );
    this.cached = {uid, id, items};
    return items;
  }

  async history(uid: string, id: string, cursor?: HistoryCursor) {
    const query = this.db.collection<ReportRequest>(this.requests(uid)).ref.orderBy('createdAt','desc');
    const snapshot = await (cursor ? query.startAfter(cursor) : query).limit(12).get();
    const items = snapshot.docs.map(doc => readMaterial(doc.id, doc.data(), id))
      .filter((item): item is Material => item?.state === 'ready');
    return {items, cursor: snapshot.size === 12 ? snapshot.docs[11] : undefined};
  }

  // Update only on an explicit link action, never by guessing from similar titles.
  async link(uid: string, id: string, title: string, item: Material) {
    const ref = this.db.doc<ReportRequest>(this.requests(uid) + '/' + item.id).ref;
    await this.db.firestore.runTransaction(async tx => {
      const data = (await tx.get(ref)).data();
      if (!data || (data.solutionId && data.solutionId !== id)) throw new Error('Report already linked');
      tx.update(ref, studioMetadata(id, title, item.byline, item.fr, item.time || Date.now()));
    });
  }

  async generate(uid: string, id: string, solution: Solution, type: string, directions: string) {
    const {studioReports, studioPrompt} = await import('../playground-steps/studio-formats');
    const format = studioReports.find(f => f.id === type);
    const source = launchSource(solution);
    if (!format || !source || !newFormats.some(f => f.id === type)) throw new Error('Missing source');
    const instruction = [format.instruction, directions.trim()].filter(Boolean).join('\n');
    const byline = plain(solution.authorName);
    const doc = this.db.doc(this.requests(uid) + '/' + this.db.createId());
    await doc.set({
      ...studioMetadata(id, plain(solution.title), byline.includes('@') ? '' : byline, false),
      prompt: studioPrompt(format, instruction, source), reportTypeId: type,
    });
    return doc.ref.id;
  }
}
