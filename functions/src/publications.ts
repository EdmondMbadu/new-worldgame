import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { createHash } from 'crypto';
import sanitize = require('sanitize-html');
import { enforcePublicReadRateLimit, isCommunityVisible, publicPreviewSolution } from './public-community';
import { assessCorrection, isPlatformAdmin } from './solution-moderation';
import { archiveIds, Fields, namesOf, Report, Revision, Updates } from './shared/publications';

interface Base { fields:Fields; version:string; slug?:string; html?:string }
let sources:Record<string,Base> | undefined;
function source(key:string):Base|undefined {
  sources ??= JSON.parse(gunzipSync(readFileSync(__dirname+'/../data/editions.json.gz')).toString());
  return sources![key];
}
// Public card permissions apply only to direct documents. Subcollections are
// excluded from the permissive legacy wildcard, and accessible only via Admin.
const root = () => admin.firestore().doc('publicCommunitySolutions/_editorial');
const editions = () => root().collection('publications');
const HttpsError = functions.https.HttpsError;
export function searchable(id:string, value:any) {
  return !archiveIds[id] && value?.statusForPublication==='approved' &&
    value.finished==='true' && isCommunityVisible(value);
}
const plain=(s:string)=>sanitize(s,{allowedTags:[],allowedAttributes:{}}).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
function communityText(html:string, fields:Fields, changes:Fields={}) {
  let count=0;
  return sanitize(html,{
    allowedTags:[...sanitize.defaults.allowedTags,'img','figure','figcaption','sup','sub','s','u'],
    allowedAttributes:{a:['href','title'],img:['src','alt','width','height'],td:['colspan','rowspan'],th:['colspan','rowspan'],'*':['id']},
    textFilter(text) {
      if(!text.trim()) return text;
      const key='paragraph'+(++count);
      fields[key]=plain(text);
      return changes[key] ? text.replace(/\S[\s\S]*\S|\S/,()=>changes[key].replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')) : text;
    },
  });
}
function communityBase(id:string,value:any):Base {
  const item=publicPreviewSolution(id,value,[],false);
  const fields:Fields={title:String(item.title),authors:String(item.authorName),credit:'',summary:plain(String(item.description))};
  const html=String(item.content);
  communityText(html,fields);
  return {fields,html,version:createHash('sha256').update(JSON.stringify([fields,html])).digest('hex')};
}
export function verifyEdits(base:Fields, proposed:unknown):Fields {
  if(!proposed||typeof proposed!=='object'||Array.isArray(proposed)) throw new HttpsError('invalid-argument','Missing changes.');
  const changes:Fields={};
  for(const [key,input] of Object.entries(proposed)){
    if(!Object.hasOwn(base,key)||typeof input!=='string') throw new HttpsError('invalid-argument','Unknown field.');
    const value=input.trim();
    if(base[key]===value) continue;
    const markers=(s:string)=>s.match(/\[\[\d+\]\]/g)?.join(' ')||'';
    if((!value && key!=='credit') || value.length>Math.max(12000,base[key].length+500) ||
        /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) || markers(value)!==markers(base[key]) ||
        (key==='title' && value.length>300) ||
        (key==='authors' && (value.includes('@')||value.split('\n').some(line=>!line.split('|')[0].trim()||line.length>180||line.split('|').length>2)))){
      throw new HttpsError('invalid-argument','Check '+key+'. Use plain text and retain the original note markers.');
    }
    changes[key]=value;
  }
  return changes;
}
function snapshot(current:any,base:Base):Revision {
  if(current && current.version!==base.version) throw new HttpsError('failed-precondition','The source edition changed. Reconcile previous corrections first.');
  return {version:base.version,revision:current?.revision||0,changes:current?.changes||{}};
}
export const publicationCatalog=functions.runWith({timeoutSeconds:30,memory:'512MB'}).https.onRequest(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(req.method!=='GET'){res.status(405).end();return;}
  try{
    enforcePublicReadRateLimit({rawRequest:req},'feed');
    const [published,overlays]=await Promise.all([
      admin.firestore().collection('solutions').where('statusForPublication','==','approved').get(),
      editions().get(),
    ]);
    const output:Updates={community:[],editions:{}};
    const byId=new Map(overlays.docs.map(doc=>[doc.id,doc.data()]));
    for(const [id,data] of byId){
      const base=source(id);
      if(base&&base.version===data.version) output.editions[id]=snapshot(data,base);
    }
    for(const doc of published.docs){
      const id=doc.id, value=doc.data();
      if(!searchable(id,value)) continue;
      const base=communityBase(id,value), version=base.version, current=byId.get('c'+id);
      const changes=current?.version===version?current.changes:{};
      const f={...base.fields,...changes};
      const preview=publicPreviewSolution(id,value,[],false);
      const item:Report={
        i:id,s:'',t:f.title,st:'',a:String(value.category||'Community').slice(0,100),as:[],
        names:namesOf(f.authors),au:namesOf(f.authors).join(', '),h:'',credit:f.credit,version,
        image:String(preview.image || ''), g:(preview.sdgs as string[]).map(Number),
        summary:f.summary,body:Object.keys(f).filter(k=>k.startsWith('paragraph')).map(k=>f[k]).join(' '),
      };
      if(Object.keys(changes).length) item.html=communityText(base.html!,{},changes);
      output.community.push(item);
    }
    res.json(output);
  }catch(error){res.status(error instanceof HttpsError?429:503).json({error:'Catalog unavailable'});}
});

export const managePublication=functions.runWith({timeoutSeconds:120,memory:'512MB'}).https.onCall(async(data,context)=>{
  if(!context.auth) throw new HttpsError('unauthenticated','Please sign in.');
  const {uid}=context.auth;
  const key=String(data?.key||''), action=String(data?.action||'');
  // Suggesting a correction remains open to members. Every editorial action,
  // including the read-only access check, uses the same current admin policy.
  let reviewer = false;
  if (action !== 'suggest') {
    const access = await root().collection('permissions').doc('reviewers').get();
    reviewer = (context.auth.token.admin === true || (access.data()?.uids || []).includes(uid))
      && await isPlatformAdmin(uid);
    if (action === 'access') return {allowed:reviewer};
    if (!reviewer) throw new HttpsError('permission-denied','Only administrators can manage publications.');
  }
  if(!/^(a\d{3,8}|c[A-Za-z0-9_-]{10,100})$/.test(key)) throw new HttpsError('invalid-argument','Invalid publication.');
  const db=admin.firestore(), ref=editions().doc(key);
  const archive=source(key);
  const live=key.startsWith('c')?db.doc('solutions/'+key.slice(1)):null;
  const resolve=(value?:any)=>{
    if(archive) return archive;
    if(live&&searchable(live.id,value)) return communityBase(live.id,value);
    throw new HttpsError('not-found','Publication unavailable.');
  };
  const base=resolve((await live?.get())?.data());
  const suggestions=ref.collection('editionSuggestions'), history=ref.collection('versions');
  if(action==='suggest'){
    const text=String(data.text||'').trim();
    if(text.length<5||text.length>3000) throw new HttpsError('invalid-argument','Use 5–3,000 characters.');
    const limit=root().collection('suggestionLimits').doc(uid);
    await db.runTransaction(async tx=>{
      const last=await tx.get(limit);
      if(Date.now()-(last.data()?.at||0)<15000) throw new HttpsError('resource-exhausted','Wait a moment before sending another suggestion.');
      tx.set(limit,{at:Date.now()});
      tx.create(suggestions.doc(),{text,uid,at:Date.now()});
    });
    return {sent:true};
  }
  const pending=ref.collection('publicationReview').doc('current');
  if(action==='inbox'){
    const groups=await Promise.all(['editionSuggestions','publicationReview'].map(n=>db.collectionGroup(n).get()));
    const keys=new Set(groups.flatMap(g=>g.docs.filter(d=>d.ref.path.startsWith(editions().path+'/')).map(d=>d.ref.parent.parent!.id)));
    const items=[];
    for(const id of keys){
      const report=source(id);
      if(report) items.push({key:id,title:report.fields['title']});
      else if(reviewer&&id.startsWith('c')){
        const doc=await db.doc('solutions/'+id.slice(1)).get();
        if(searchable(doc.id,doc.data()))items.push({key:id,title:doc.get('title')});
      }
    }
    return items;
  }
  if(action==='read'){
    const [now,queue,previous,proposed]=await Promise.all([ref.get(),suggestions.orderBy('at','desc').limit(50).get(),
      history.orderBy('revision','desc').limit(50).get(),pending.get()]);
    return {fields:base.fields,current:snapshot(now.data(),base),slug:base.slug||'',reviewer,
      suggestions:queue.docs.map(d=>({id:d.id,text:d.get('text'),at:d.get('at')})),
      history:previous.docs.map(d=>({revision:d.get('revision'),at:d.get('at')})),
      pending:proposed.data()||null};
  }
  if(action==='resolve' && /^[A-Za-z0-9]{20}$/.test(data.id)){
    await suggestions.doc(data.id).delete();return {ok:true};
  }
  if(action==='previewVersion' && Number.isSafeInteger(data.revision)){
    const saved=await history.doc(String(data.revision)).get();
    if(!saved.exists) throw new HttpsError('not-found','Revision not found.');
    return snapshot(saved.data(),base);
  }
  if(!['save','approve','reject'].includes(action) || (action!=='save'&&!reviewer)) throw new HttpsError('permission-denied','Review requires an administrator.');
  const current=snapshot((await ref.get()).data(),base);
  const proposed=(await pending.get()).data();
  if(data.version!==base.version || data.revision!==current.revision || (data.proposalId||'')!==(proposed?.id||'')) {
    throw new HttpsError('aborted','Another editor made changes. Reload before continuing.');
  }
  if(action==='save'&&proposed) throw new HttpsError('failed-precondition','A proposed revision is awaiting review.');
  if(action!=='save' && (!proposed||proposed.version!==base.version||proposed.revision!==current.revision)) throw new HttpsError('aborted','Proposal unavailable.');
  const changes=verifyEdits(base.fields,action==='save'?data.changes:proposed?.changes);
  const before={...base.fields,...current.changes}, after={...base.fields,...changes};
  let size=0;
  for(const k of Object.keys(before)){
    const a=before[k],b=after[k];if(a===b) continue;
    let start=0,end=0;
    while(start<Math.min(a.length,b.length)&&a[start]===b[start]) start++;
    while(end<Math.min(a.length,b.length)-start&&a[a.length-1-end]===b[b.length-1-end]) end++;
    size+=Math.max(a.length,b.length)-start-end;
  }
  if(!size && action!=='reject') throw new HttpsError('invalid-argument','No changes to publish.');
  const queue=action==='save' && (size>80||before['authors']!==after['authors']||data.substantial===true);
  const policy=queue||action==='reject'?'':await assessCorrection(after['title'],Object.values(after).join('\n'));
  return db.runTransaction(async tx=>{
    if(live&&resolve((await tx.get(live)).data()).version!==base.version) throw new HttpsError('aborted','Source changed.');
    const latest=snapshot((await tx.get(ref)).data(),base);
    if(latest.revision!==current.revision || (await tx.get(pending)).data()?.id!==proposed?.id) throw new HttpsError('aborted','Another editor made changes. Reload before continuing.');
    if(action==='reject'){tx.delete(pending);return {rejected:true};}
    const at=Date.now();
    if(queue){
      tx.create(pending,{...current,id:history.doc().id,changes,at,uid});
      return {queued:true};
    }
    const next={version:base.version,changes,revision:current.revision+1,at,uid,policy,submittedBy:proposed?.uid||uid};
    if(!current.revision) tx.create(history.doc('0'),{...current,at});
    tx.create(history.doc(String(next.revision)),next);
    tx.set(ref,next);
    if(proposed) tx.delete(pending);
    return {published:true};
  });
});
