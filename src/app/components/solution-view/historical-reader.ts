import {Report, Revision} from '../../../../functions/src/shared/publications';
import {applyRevision} from '../../utils/publication';

export function historicalContent(html:string, original:string, update?:Revision){
  const doc=new DOMParser().parseFromString(html,'text/html');
  const body=doc.querySelector('article.doc #text');
  if(!body) throw new Error('Archive edition unavailable');
  applyRevision(doc,update);
  body.querySelectorAll('#build,.anchor,.ph-icon').forEach(e=>e.remove());
  const old=doc.createElement('template');
  old.innerHTML=original;
  const figures=doc.createElement('section');
  for(const image of Array.from(old.content.querySelectorAll('img'))){
    const figure=doc.createElement('figure');
    image.removeAttribute('style'); image.removeAttribute('class');
    image.removeAttribute('height'); image.removeAttribute('width');
    figure.append(image);
    figures.append(figure);
  }
  if(figures.children.length){
    const title=doc.createElement('h2');title.textContent='Original illustrations';figures.prepend(title);
    const notes=body.querySelector('.notes,.provenance');
    if(notes)notes.before(figures);else body.append(figures);
  }
  return body.innerHTML;
}

// Some account reports have no matching PDF. Keep their images and exact text
// while removing line-level formatting and restoring real lists.
export function overviewContent(original:string,doc:Document){
  const template=doc.createElement('template');
  template.innerHTML=original.replace(/&nbsp;|\u00a0/g,' ');
  template.content.querySelectorAll('[style],[class]').forEach(e=>{e.removeAttribute('style');e.removeAttribute('class')});
  for(const p of Array.from(template.content.querySelectorAll('p'))){
    if(!p.textContent?.trim()&&!p.querySelector('img,video,table')){p.remove();continue;}
    if(!/^\s*•/.test(p.textContent||''))continue;
    const list=p.previousElementSibling?.tagName==='UL'?p.previousElementSibling:doc.createElement('ul');
    if(!list.parentElement && !list.parentNode)p.before(list);
    const item=doc.createElement('li');
    item.innerHTML=p.innerHTML.replace(/^\s*•\s*/,'').replace('sheet ice shelfs','sheet ice shelves');
    list.append(item);
    if(item.textContent?.includes('The following pages present')){
      const [text,tail]=item.innerHTML.split('The following pages present');
      item.innerHTML=text.trim().replace(/strength$/, 'strength.');
      p.innerHTML='The following pages present'+tail;
    }else p.remove();
  }
  return template.innerHTML;
}

export function archivePage(row:Report){
  return fetch('/solutions/'+row.s+'/',{signal:AbortSignal.timeout(10000)}).then(res=>{if(!res.ok)throw new Error('Missing report');return res.text();});
}
