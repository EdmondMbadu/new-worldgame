export const ARCHIVE_UID = 'cackSlBFXXQL9H0XkMlNguahpDm2';
export const COLLECTION = 'Global Solutions Lab · Historical Collection';
export const climateOverview = 'QVbKZJobuCeuXIxSqmlB';
// Membership is explicit. Similar titles or shared names are not proof of identity.
export const archiveIds: Record<string,number> = {
  oDdtKH7NumRgbtgnMVXF:1902, oYdocdZHLAbAcRd03YVI:1908, XeYbNnl1ZRXbLGoJQ5Fe:1966,
  RW6yDQXeEI4ovvoQnViA:2480, BeaidaqUSl6UzmBogqih:1915,
  Rnw09aimSaDAZ57V0qAe:2479, o0eqjssL6yn1qZVqAY60:2520,
};
export type Fields = Record<string,string>;
export interface Report {
  i:number|string; s:string; t:string; st:string; a:string; as:string[]; g:number[];
  image?:string; thumbnail?:string; minutes?:number;
  names:string[]; au:string; h:string; version:string; credit?:string; summary?:string; body?:string; html?:string;
}
export interface Revision {version:string; changes:Fields; revision:number}
export interface Updates {editions:Record<string,Revision>; community:Report[]}
export function namesOf(authors:string):string[] {
  return authors.split('\n').map(x=>x.split('|')[0].trim()).filter(Boolean);
}
export function publicationPath(row:Report) {
  return row.s ? '/solutions/'+row.s+'/' : '/solution-view/'+encodeURIComponent(row.i);
}
export function authorPath(name:string) { return '/report-author?name='+encodeURIComponent(name); }
export const normalize = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// One insertion, deletion, substitution or transposition. No fuzzy short words.
function near(a:string,b:string) {
  if(a.length<5 || Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while(i<a.length&&a[i]===b[i]) i++;
  if(a.length!==b.length) return a.length>b.length ? a.slice(i+1)===b.slice(i) : a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1) || (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
}
export function reportIndex(row:Report) {
  const names=row.names.map(normalize), title=normalize(row.t), sub=normalize(row.st);
  const meta=normalize([row.a,...row.as,row.h,...row.g.map(n=>'SDG '+n),row.au].join(' '));
  const keywords=[title,sub,...names].join(' ').split(' ');
  const body=normalize([row.summary,row.body].join(' '));
  const score=(query:string)=>{
    if(!query) return 0;
    if(names.includes(query)||title===query) return 1000;
    let total=0;
    const tokens=query.split(' ').slice(0,16);
    for(const term of tokens){
      const boundary=' '+term;
      if(names.some(n=>(' '+n).includes(boundary))) total+=30;
      else if((' '+title).includes(boundary)) total+=25;
      else if((' '+sub+' '+meta).includes(boundary)) total+=14;
      else if(keywords.some(x=>near(term,x))) total+=9;
      else if((' '+body).includes(boundary)) total+=1;
      else return 0;
    }
    return total+(title.includes(query)?35:0);
  };
  return {row,score};
}
export function matchedAuthor(row:Report, query:string) {
  const q=normalize(query);
  return row.names.find(n=>normalize(n)===q) || row.names.find(n=>q&&q.split(' ').every(t=>normalize(n).split(' ').some(w=>w.startsWith(t)||near(t,w))));
}
export function updateReport(row:Report, update?:Revision):Report {
  if(!update || update.version!==row.version) return row;
  const c=update.changes;
  const names=c['authors']?namesOf(c['authors']):row.names;
  return {...row,names,au:c['authors']?c['authors'].replace(/\n/g,', '):row.au,
    t:c['title']||row.t,st:c['subtitle']||row.st,credit:c['credit']??row.credit,summary:c['summary']||row.summary};
}
export function searchSections(sections:string[][], changes:Fields={}) {
  return sections.map(([title,key,...values])=>[changes[key]||title,values.map((v,i)=>i%2===0?(changes[v]??values[i+1]):'').filter(Boolean).join(' ')]);
}
