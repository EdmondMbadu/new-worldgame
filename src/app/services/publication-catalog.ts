import { Injectable } from '@angular/core';
import { catchError, combineLatest, filter, from, map, of, shareReplay, startWith } from 'rxjs';
import { matchedAuthor, normalize, Report, reportIndex, searchSections, updateReport, Updates } from '../../../functions/src/shared/publications';
import { publicationUpdates } from '../utils/publication';

type Texts=Record<string,string[][]>;
interface Library { rows:Report[]; text:string }
async function json<T>(url:string):Promise<T>{
  const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('Library unavailable');
  return response.json();
}
@Injectable({providedIn:'root'})
export class PublicationCatalog {
  private library?:Promise<Library>;
  private texts?:Promise<Texts>;
  private dynamic?:Promise<Updates>;
  private expires=0;
  private results?:ReturnType<PublicationCatalog['load']>;
  private index(){
    return this.library??=json<Library>('/solutions/catalog.json').catch(error=>{this.library=undefined;throw error;});
  }
  async archive(){return (await this.index()).rows;}
  warm(){
    void this.index().catch(()=>{});
    void this.updates().catch(()=>{});
  }
  invalidate(){
    this.expires=0; this.results=undefined;
  }
  updates(){
    if(!this.dynamic||Date.now()>=this.expires){
      this.expires=Date.now()+30000; this.results=undefined;
      this.dynamic=publicationUpdates().catch(error=>{this.expires=Date.now()+5000;throw error;});
    }
    return this.dynamic;
  }
  async catalog(){
    const [{rows},updates]=await Promise.all([this.index(),this.updates().catch(()=>null)]);
    return {rows:[...rows.map(r=>updateReport(r,updates?.editions['a'+r.i])),...(updates?.community||[])],updates};
  }
  private load(){
    const index=this.index();
    const text=this.texts??=index.then(l=>json<Texts>(l.text)).catch(e=>{this.texts=undefined;throw e});
    return combineLatest([
      from(index),
      from(text).pipe(catchError(()=>of(null)),startWith(undefined)),
      from(this.updates()).pipe(catchError(()=>of(null)),startWith(undefined)),
    ]).pipe(map(([library,texts,updates])=>{
      const archive=library.rows.map(r=>{
        const update=updates?.editions['a'+r.i];
        const sections=searchSections(texts?.[r.i]||[], update?.version===r.version?update.changes:{});
        return reportIndex({...updateReport(r,update),body:sections.flat().join(' ')});
      });
      return {
        rows: [...archive, ...(updates?.community || []).map(reportIndex)],
        pending: texts === undefined || updates === undefined,
      };
    }),shareReplay({bufferSize:1,refCount:false}));
  }
  search(term:string,limit=8){
    if(Date.now()>=this.expires) this.invalidate();
    const query=normalize(term);
    const results=this.results??=this.load();
    // Display early hits immediately. An empty partial index is not a
    // definitive answer while the body text or community list is in flight.
    return results.pipe(
      map(({rows, pending}) => {
        const hits = rows.map(({row,score}) => ({row,score:score(query)}))
          .filter(hit => hit.score > 0)
          .sort((a,b) => b.score-a.score || a.row.t.localeCompare(b.row.t))
          .slice(0,limit)
          .map(({row}) => ({row,author:matchedAuthor(row,term)}));
        return {hits, pending};
      }),
      filter(({hits,pending}) => !pending || hits.length > 0),
      map(({hits}) => hits),
    );
  }
}
