import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PublicationCatalog } from '../../services/publication-catalog';
import { normalize, publicationPath, Report } from '../../../../functions/src/shared/publications';

@Component({
  standalone:true,
  styleUrl:'./publication.css',
  template:`
  <main>
    <a href="/solutions/" class="back">← Solutions Library</a>
    @if (loading){ <p role="status">Finding publications…</p> }
    @else if(error){ <p role="alert">The library could not be loaded. Please try again.</p> }
    @else if(!authored.length&&!credits.length){<h1>No published work found</h1><a href="/solutions/">Search the library</a>}
    @else {
      <header>
        <p class="eyebrow">Global Solutions Lab · Publication credits</p>
        <h1>{{ name }}</h1>
        <p>{{ authored.length }} authored {{ authored.length===1?'solution':'solutions' }} · {{ credits.length }} additional {{ credits.length===1?'contribution':'contributions' }}</p>
        <div class="actions"><button (click)="copy(link,'Portfolio link')">Copy portfolio link</button>
        <a [href]="search">Search this name →</a></div>
      </header>
      <p role="status">{{ message }}</p>
      @for(group of groups;track group.title){
        @if(group.items.length){
          <h2>{{group.title}}</h2>
          @for (item of group.items;track item.i){
            <article>
              <p class="eyebrow">{{item.a}} · {{ item.s?'Historical Collection':'Community' }}</p>
              <h3><a [href]="url(item)">{{ item.t }} ↗</a></h3>
              @if(item.st){<p>{{item.st}}</p>}
              <p>By {{item.names.join(', ')}}</p>
              <button class="secondary" (click)="cite(item)">Copy citation</button>
            </article>
          }
        }
      }
      <footer>Credits are grouped by the name printed in each report. They do not verify a member account.</footer>
    }
  </main>`
})
export class AuthorComponent {
  private catalog=inject(PublicationCatalog);
  private param=inject(ActivatedRoute).snapshot.queryParamMap.get('name')?.trim()||'';
  readonly authored:Report[]=[];
  readonly credits:Report[]=[];
  readonly groups=[{title:'Authored solutions',items:this.authored},{title:'Additional contributions',items:this.credits}];
  readonly url=publicationPath;
  link=location.href;
  name='';
  search='';
  loading=true;
  error=false;
  message='';
  async ngOnInit(){
    try{
      const query=normalize(this.param);
      const {rows}=await this.catalog.catalog();
      if(!query)return;
      for(const row of rows){
        const author=row.names.find(n=>normalize(n)===query);
        const helper=row.credit?.split(/[:,;]|\band\b/).map(part=>part.replace(/\s*\([^)]*\)/g,'').trim()).find(n=>normalize(n)===query);
        if(author)this.authored.push(row);
        else if(helper)this.credits.push(row);
        if(author||helper)this.name=author||helper||'';
      }
      this.search='/solutions/?q='+encodeURIComponent(this.name);
      if(this.name)document.title=this.name+' · Global Solutions Lab publications';
    } catch {this.error=true;}finally{this.loading=false;}
  }
  cite(r:Report){void this.copy(r.names.join(', ')+'. “'+r.t+(r.st?': '+r.st:'')+'.” Global Solutions Lab. '+location.origin+this.url(r),'Citation');}
  async copy(text:string,label:string){
    try{await navigator.clipboard.writeText(text);this.message=label+' copied.';}
    catch{this.message=text;}
  }
}
