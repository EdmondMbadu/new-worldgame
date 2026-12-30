import {authorPath, Revision, Updates} from '../../../functions/src/shared/publications';

export async function publicationUpdates():Promise<Updates>{
  const response=await fetch('/api/publications',{cache:'no-store', signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw new Error('Community catalog unavailable');
  return response.json();
}

// Render field text as text. Reuse existing footnote targets and allow only
// web URLs. A correction cannot inject markup, styles or scripts.
export function applyRevision(doc:Document, revision?:Revision) {
  const article=doc.querySelector<HTMLElement>('article.doc');
  if(!revision || !article || article.dataset['version']!==revision.version) return;
  const changes=revision.changes;
  const by=article.querySelector<HTMLElement>('#byline')!;
  const authors=changes['authors'];
  if(authors){
    by.replaceChildren();
    by.classList.remove('many');
    const label=doc.createElement('span');
    label.className='by-l'; label.textContent='By'; by.append(label);
    for(const entry of authors.split('\n')){
      const [name,from]=entry.split('|').map(x=>x.trim());
      const span=doc.createElement('span'), a=doc.createElement('a');
      span.className='au'; a.href=authorPath(name); a.textContent=name;
      span.append(a); if(from) span.append(' ('+from+')'); by.append(span);
    }
  }
  if(changes['credit']&&!article.querySelector('.credit')){
    const credit=doc.createElement('p'); credit.className='credit';credit.dataset['field']='credit'; by.after(credit);
  }
  article.querySelectorAll<HTMLElement>('[data-field]').forEach(el=>{
    const key=el.dataset['field']!, value=changes[key];
    if(value==null) return;
    const refs=Array.from(el.querySelectorAll('sup.fn'));
    el.replaceChildren();
    for(const part of value.split(/\n\n+/)){
      const target=key==='summary'?doc.createElement('p'):el;
      for(const chunk of part.split(/(\[\[\d+\]\]|https?:\/\/[^\s<>"\[\]]+)/g)){
        if(/^\[\[\d+\]\]$/.test(chunk)&&refs.length) target.append(refs.shift()!);
        else if(/^https?:\/\//.test(chunk)){
          const a=doc.createElement('a');a.href=chunk;a.textContent=chunk;a.rel='noopener';a.target='_blank';a.className='url';target.append(a);
        } else target.append(chunk);
      }
      if(target!==el) el.append(target);
    }
    if(key.startsWith('heading')){
      const id=el.closest('section')?.id;
      doc.querySelectorAll('a[href^="#"]').forEach(a=>{
        if(a.getAttribute('href')==='#'+id && a.closest('#toc, #toc-sheet'))a.textContent=el.textContent;
      });
    }
  });
  const title=article.querySelector('h1')!.textContent||'';
  doc.title=title+' · Solutions Library';
  const cite=doc.getElementById('cite-btn');
  if(cite){
    const names=Array.from(by.querySelectorAll('.au a'),a=>a.textContent).join(', ');
    const subtitle=article.querySelector('.subtitle')?.textContent;
    cite.dataset['cite']=names+'. “'+title+(subtitle?': '+subtitle:'')+'.” Global Solutions Lab, Solutions Library. '+doc.querySelector('link[rel=canonical]')?.getAttribute('href');
  }
}
