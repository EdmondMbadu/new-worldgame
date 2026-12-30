import { Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AngularFireFunctions } from '@angular/fire/compat/functions';
import { firstValueFrom, take } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { isPlatformAdminUser } from '../../utils/solution-ownership';
import { AuthService } from '../../services/auth.service';
import { PublicationCatalog } from '../../services/publication-catalog';
import { Fields, publicationPath, Revision } from '../../../../functions/src/shared/publications';

interface Desk{
  fields:Fields; current:Revision; reviewer:boolean; slug:string;
  suggestions:{id:string;text:string;at:number}[];
  history:{revision:number;at:number}[];
  pending:(Revision & {id:string})|null;
}
@Component({
  standalone:true,imports:[FormsModule,DatePipe,RouterLink],
  templateUrl:'./editor.component.html',styleUrl:'./publication.css',
})
export class EditorComponent{
  private route=inject(ActivatedRoute);
  private catalog=inject(PublicationCatalog);
  private auth=inject(AuthService);
  private functions=inject(AngularFireFunctions);
  key=this.route.snapshot.paramMap.get('key')||'';
  private readonly requested=this.route.snapshot.queryParamMap.has('edit');
  private readonly viewer=toSignal(this.auth.user$);
  private editorUid='';
  get edit(){
    const user=this.viewer();
    return !!this.desk && user?.uid===this.editorUid && isPlatformAdminUser(user);
  }
  returnUrl=location.pathname+location.search;
  get signed(){ return !!this.viewer()?.uid; }
  desk?:Desk;
  original:Fields={};
  draft:Fields={};
  busy=true;
  preview=false;
  substantial=false;
  error='';
  status='';
  suggestion='';
  query='';
  title='';
  url='/solutions/';
  signIn='/login';
  inbox:{key:string;title:string}[]=[];
  async ngOnInit(){
    document.title='Publication corrections · Global Solutions Lab';
    await this.run(async()=>{
      const user=await firstValueFrom(this.auth.user$.pipe(take(1)));

      if(this.key.startsWith('a')){
        const row=(await this.catalog.archive()).find(r=>'a'+r.i===this.key);
        if(row){this.title=row.t;this.url=publicationPath(row);}
      }else{
        const row=(await this.catalog.catalog()).rows.find(r=>'c'+r.i===this.key);
        if(row){this.title=row.t;this.url=publicationPath(row);}
      }
      if(!this.title)throw Error('Publication unavailable.');
      if (this.requested && user?.uid && isPlatformAdminUser(user)) {
        this.editorUid=user.uid;
        try {
          await this.reload();
        } catch (error:any) {
          if (error?.code !== 'functions/permission-denied') throw error;
        }
      }
    });
  }
  private async call(action:string,extra:object={}){
    return firstValueFrom(this.functions.httpsCallable('managePublication',{timeout:125000})({key:this.key,action,...extra}));
  }
  private async run(fn:()=>Promise<void>){
    this.busy=true;this.error='';this.status='';
    try{await fn();}catch(e:any){
      this.error=e?.message||'Could not complete the request. Please try again.';
    }finally{this.busy=false;}
  }
  async reload(){
    const desk:Desk=await this.call('read');
    this.desk=desk;
    this.original={...desk.fields,...desk.current.changes};
    this.title=this.original['title'];
    this.draft=desk.pending?{...desk.fields,...desk.pending.changes}:{...this.original};
    this.preview=!!desk.pending;this.substantial=false;this.query='';
  }
  get changed(){return Object.keys(this.original).filter(k=>this.original[k]!==this.draft[k]);}
  get visible(){
    const query=this.query.toLowerCase().trim();
    return Object.keys(this.original).filter(k=>!query||[this.label(k),this.original[k],this.draft[k]].join(' ').toLowerCase().includes(query));
  }
  label(key:string){
    const parts=key.match(/^section(\d+)_(\d+)$/);
    if(parts)return (this.draft['heading'+parts[1]]||'Text')+' · '+(+parts[2]+1);
    if(key==='authors')return 'Authors · One per line, with optional country after |';
    if(key==='credit')return 'Contributors and advisors';
    if(key==='summary')return 'In brief';
    return key[0].toUpperCase()+key.slice(1).replace(/(\d+)/,' $1');
  }
  rows(key:string){return Math.min(14,Math.max(2,Math.ceil(this.draft[key].length/80)+this.draft[key].split('\n').length));}
  suggest(){void this.run(async()=>{
    await this.call('suggest',{text:this.suggestion});this.suggestion='';
    this.status='Thank you. Your suggestion is in the editorial inbox.';
  });}
  resolve(id:string){void this.run(async()=>{
    await this.call('resolve',{id});this.desk!.suggestions=this.desk!.suggestions.filter(s=>s.id!==id);this.status='Suggestion resolved.';
  });}
  viewInbox(){void this.run(async()=>{this.inbox=await this.call('inbox');if(!this.inbox.length)this.status='The editorial inbox is empty.';});}
  restore(revision:number){void this.run(async()=>{
    const version:Revision=await this.call('previewVersion',{revision});
    this.draft={...this.desk!.fields,...version.changes};this.preview=true;
    this.status='Previewing revision '+revision+'. No changes have been saved.';
  });}
  save(action:string){
    const desk=this.desk!;
    const changes=Object.fromEntries(Object.entries(this.draft).filter(([k,v])=>v!==desk.fields[k]));
    void this.run(async()=>{
      const result=await this.call(action,{version:desk.current.version,revision:desk.current.revision,proposalId:desk.pending?.id||'',changes,substantial:this.substantial});
      this.catalog.invalidate();
      await this.reload();
      this.status=result.published?'Correction published. The previous version is in history.':result.queued?'Submitted for editorial review. The current edition remains available.':'Proposal declined. The current edition remains available.';
    });
  }
}
