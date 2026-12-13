import { Injectable } from '@angular/core';
import { defer, finalize, Observable, shareReplay } from 'rxjs';
import { SlpLaunchResource, SlpLaunchResourceService, SlpLocationContext } from '../../services/slp-launch-resource.service';
import { SlpReachPerson, SlpReachService } from '../../services/slp-reach.service';
import { emailAddress, Lane, Lead, uniqueLeads, webUrl } from './launch';

export interface SearchScope {
  solutionId: string;
  uid: string;
  lane: Lane;
  location: SlpLocationContext;
}
type Match = Lead & (SlpReachPerson | SlpLaunchResource);
export interface Results {
  leads: Match[];
  generatedAt: string;
  nextPage: number;
  message?: string;
}
export type SearchMode = 'find' | 'more' | 'refresh';
const blank = (): Results => ({leads: [], generatedAt: '', nextPage: 1});

function resource(r: SlpLaunchResource): Match {
  return { ...r, kind: r.type, source: 'search', url: webUrl(r.url), why: r.whyRelevant,
    fit: r.specificFit, next: r.nextAction, contact: r.contactHint };
}
function person(p: SlpReachPerson): Match {
  return { ...p, lane: 'reach', source: 'search', url: webUrl(p.url), email: emailAddress(p.email),
    kind: [p.title, p.organization].filter(Boolean).join(' · '), why: p.whyRelevant,
    next: 'Check their role and contact details at the source before reaching out.' };
}

@Injectable({providedIn: 'root'})
export class LaunchSearchService {
  constructor(private resources: SlpLaunchResourceService, private experts: SlpReachService) {}

  // A search can outlive its tab. Rejoin it on return without issuing a second paid request.
  private running = new Map<string, Observable<Results>>();
  pending(scope: SearchScope) { return this.running.get(JSON.stringify(scope)); }

  private localId(scope: SearchScope) {
    return encodeURIComponent(scope.solutionId) + ':' + encodeURIComponent(scope.uid);
  }
  private hidden(scope: SearchScope) {
    return [...this.experts.readDismissedIds(scope.solutionId), ...this.experts.readDismissedIds(this.localId(scope))];
  }
  dismiss(scope: SearchScope, id: string) {
    this.experts.dismissPerson(this.localId(scope), id);
  }

  read(scope: SearchScope): Results {
    const {lane, location} = scope;
    const solutionId = this.localId(scope);
    if (!scope.solutionId || !scope.uid) return blank();
    if (lane === 'reach') {
      const found = this.experts.readCachedSearch({solutionId, ...location});
      const hidden = this.hidden(scope);
      if (!found) return blank();
      const leads = found.people.map(person).filter(p => p.url && !hidden.includes(p.id));
      return { leads: uniqueLeads(leads), generatedAt: found.generatedAt, nextPage: found.nextPage };
    }
    const found = this.resources.readCachedSearch({solutionId, lane, location});
    if (!found) return blank();
    return { leads: uniqueLeads(found.resources.map(resource).filter(r => r.url)), generatedAt: found.generatedAt, nextPage: 2 };
  }

  search(scope: SearchScope, mode: SearchMode, current: Results): Observable<Results> {
    const key = JSON.stringify(scope);
    const existing = this.running.get(key);
    if (existing) return existing;
    const request = defer(() => this.lookup(scope, mode, current)).pipe(
      finalize(() => this.running.delete(key)), shareReplay({bufferSize: 1, refCount: false}),
    );
    this.running.set(key, request);
    return request;
  }

  private async lookup(scope: SearchScope, mode: SearchMode, current: Results): Promise<Results> {
    const { solutionId, lane, location } = scope;
    const more = mode === 'more';
    const common = {solutionId, pageSize: 5, forceRefresh: mode === 'refresh'};
    const excludedIds = more ? current.leads.map(lead => lead.id) : [];
    const local = this.localId(scope);
    let leads: Match[];
    let generatedAt: string;
    let nextPage = 2;
    let cache: () => void;

    if (lane === 'reach') {
      const hidden = this.hidden(scope);
      const data = await this.experts.findPeople({...common, city: location.city || '', region: location.region || '',
        country: location.country || '', page: more ? current.nextPage : 1, excludedIds: [...excludedIds, ...hidden]});
      nextPage = data.nextPage;
      generatedAt = data.generatedAt;
      leads = uniqueLeads([...(more ? current.leads : []), ...data.people.map(person)
        .filter(p => p.url && !hidden.includes(p.id) && !excludedIds.includes(p.id))]);
      cache = () => this.experts.writeCachedSearch({solutionId: local, ...location}, {...data, people: leads as SlpReachPerson[]});
    } else {
      const data = await this.resources.findResources({...common, lane, location, append: more, excludedIds});
      generatedAt = data.generatedAt;
      leads = uniqueLeads([...(more ? current.leads : []), ...data.resources.map(resource)
        .filter(r => r.url && !excludedIds.includes(r.id))]);
      cache = () => this.resources.writeCachedSearch({solutionId: local, lane, location}, {...data, resources: leads as SlpLaunchResource[]});
    }
    if (leads.length <= (more ? current.leads.length : 0)) {
      return {...current, message: 'No new matches this time. Try a wider location or check again later.'};
    }
    try { cache(); } catch { /* A full browser cache should never hide successful results. */ }
    return {leads, nextPage, generatedAt};
  }
}
