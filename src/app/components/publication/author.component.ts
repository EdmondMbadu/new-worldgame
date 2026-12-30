import { communityCover, fallbackCover } from '../../../../functions/src/solution-cover';
import { Component, inject, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PublicationCatalog } from '../../services/publication-catalog';
import { normalize, publicationPath, Report } from '../../../../functions/src/shared/publications';

@Component({
  standalone:true,
  styleUrl:'./author.component.css',
  templateUrl:'./author.component.html',
})
export class AuthorComponent implements OnDestroy {
  private readonly catalog=inject(PublicationCatalog);
  private readonly param=inject(ActivatedRoute).snapshot.queryParamMap.get('name')?.trim()||'';
  readonly authored:Report[]=[];
  readonly credits:Report[]=[];
  readonly groups=[{title:'Authored solutions',items:this.authored},{title:'Additional contributions',items:this.credits}];
  readonly url=publicationPath;
  readonly link=location.href;
  name='';
  search='';
  loading=true;
  error=false;
  message='';
  private dismiss?:ReturnType<typeof setTimeout>;
  ngOnDestroy(){ clearTimeout(this.dismiss); }
  cover(row:Report) {
    return communityCover({image:row.image,category:row.a,title:row.t,solutionId:String(row.i)});
  }
  sources(row:Report) {
    return row.thumbnail && row.image ? row.thumbnail+' 480w, '+row.image+' 960w' : null;
  }
  excerpt(row:Report) {
    return row.summary?.replace(/\[\[\d+\]\]/g,'').trim();
  }
  fallback(event:Event,row:Report) {
    const img=event.target as HTMLImageElement;
    const backup=fallbackCover({title:row.t,category:row.a,solutionId:String(row.i)});
    img.removeAttribute('srcset');
    if(img.getAttribute('src')!==backup) img.src=backup;
  }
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
    clearTimeout(this.dismiss);
    try{
      await navigator.clipboard.writeText(text);
      this.message=label+' copied.';
      this.dismiss=setTimeout(()=>this.message='',2500);
    }
    catch{this.message=text;}
  }
}
