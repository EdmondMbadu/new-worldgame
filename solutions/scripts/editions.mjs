import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Repairs are applied after extraction so regenerating the PDF corpus is safe.
const note = n => '\u2063' + n + '\u2063';
const clean = text => text.replace(/&amp;/g, '&').replace(/\u00ad/g, '')
  .replace(/(\S)(?=https?:\/\/)/gi, '$1 ').replace(/[ \t\u00a0]+/g,' ').trim();
const fieldsText = text => text.replace(/\u2063(\d+)\u2063/g,'[[$1]]');

const copyedits = JSON.parse(readFileSync(new URL('../data/copyedits.json', import.meta.url)));
function proofread(s) {
  if (!copyedits[s.id]) return;
  const blocks = s.sections.flatMap(section => section.blocks);
  for (const [before, after] of Object.entries(copyedits[s.id])) {
    const matches = blocks.filter(b => b.x?.includes(before));
    if (s.summary?.includes(before)) s.summary = s.summary.replace(before, () => after);
    else if (!matches.length) throw new Error('Review copyedit in ' + s.id + ' for ' + before);
    for (const block of matches) block.x = block.x.replace(before, () => after);
  }
}

function restoreClinicReport(s) {
  const [team, intro, conclusion, appendix] = s.sections;
  s.credit = team.blocks[0].x.replace(/^Author: .*?Advisors:/, 'Advisors:');
  s.subtitle = 'Electrifying Africa through healthcare · Phased accumulation of solar power production';
  s.notes = JSON.parse(readFileSync(new URL('../data/clinic-notes.json', import.meta.url)));
  const footnotes = appendix.blocks.findIndex(b=>b.x==='Footnotes');
  if (footnotes < 0) throw new Error('Check the clinic report appendix');
  appendix.blocks.splice(footnotes);
  appendix.blocks = appendix.blocks.filter(b=>!b.x?.startsWith('Item Quantity Unit Cost'));
  s.summary = s.summary.replace('local healthcare facilities.', 'local healthcare facilities.' + note(1))
    .replace('access to electricity. This', 'access to electricity.'+note(2)+' This')
    .replace('not electrified.', 'not electrified.'+note(3)+note(4));
  const tables=JSON.parse(readFileSync(new URL('../data/clinic-tables.json',import.meta.url)));
  appendix.blocks.splice(25);
  for (const [i,n] of [[3,14],[4,15],[7,16],[8,17],[9,18],[12,14],[13,19],[15,20],[17,21],[20,22],[22,22],[24,22]]){
    appendix.blocks[i].x+=note(n);
  }
  tables.forEach((rows,i)=>{
    const kW=[1,5,25][i];
    appendix.blocks.push(
      {t:'h3',x:['Stand-Alone System','Micro-Grid','Mini-Grid'][i]+' ('+kW+' kW)'},
      {t:'table',rows:rows.map(row=>row.map(cell=>cell.replace(/\[\[(\d+)\]\]/g,(_,n)=>note(n))))},
      {t:'p',x:'*'.repeat(i+1)+' Cost per watt of the '+kW+' kW system is the total cost divided by '+kW+',000 watts.'},
    );
  });
  const anchors=[
    ['(SSA) had access to electricity.',2],['across the entire region.',2],['lower energy access.',3],
    ['200 kWh/year of electricity.',2],['4,148 kWh/year, respectively.',2],['a few hours a day.',2],
    ['approved electrification plan.',4],['productive use of electrification.',4],['financial aspects of electrification.',3],
    ['Africa are without access to electricity.',5],['five miles away.',6],['60 light bulbs for a period of a day.',7],
    ['2023 is $2.95 USD.',9],['USD per kWh sold.',12],['Means of electrification and possible uses.',13],
    ['air circulation systems.',1],['an unreliable supply.',2],['the most basic equipment.',1],
    ['current efforts will be outpaced.',2],['population without energy.',2],['economic transformation.',3],
  ];
  for(const block of [...intro.blocks,...conclusion.blocks]){
    for(const [phrase,n] of anchors) if(block.x?.includes(phrase))block.x=block.x.replace(phrase,()=>phrase+note(n));
  }
  const parts = [{...intro,blocks:[]}];
  for(const b of intro.blocks){
    const kind = { 'Preferred State':'preferred', Strategy:'strategy', Costs:'cost' }[b.x];
    if (kind && b.t==='h3') parts.push({id:b.x.toLowerCase().replaceAll(' ','-'),kind,h:b.x,blocks:[]});
    else parts.at(-1).blocks.push(b);
  }
  s.sections=[...parts,conclusion,appendix];
}

export function prepareEdition(s) {
  if (s.id===2480) restoreClinicReport(s);
  if (s.id===1929) Object.assign(s,JSON.parse(readFileSync(new URL('../data/dharavi-sources.json',import.meta.url))));
  if(s.id===2392 && s.refs[0]?.startsWith('/03/09/'))s.notes.find(n=>n.n==='2').x+=s.refs.shift();
  if(s.id===1953){
    // A PDF row beginning "4.5" was incorrectly recognized as footnote 4.
    s.notes=s.notes.filter(n=>n.n!=='4');
    s.sections.at(-1).blocks.splice(-2,2,{t:'table',rows:[
      ['Wind speed (m/sec)','2','3','4','5','6','7','8','9','10'],
      ['Wind speed (miles/hr)','4.5','5.5','9','11','13.5','15.5','18','20','22'],
      ['kWh with 8 turbines','0.4','1.3','3','6','10','17','25','36','50'],
      ['kWh with 20 turbines','1','3.3','8','15','27','42','64','91','125'],
    ]});
  }
  if(s.id===1947){
    // Preserve the source's scoring grid in place via the original page.
    s.notes=s.notes.filter(n=>n.n!=='199');
    const grid=s.sections.flatMap(sec=>sec.blocks).find(b=>b.t==='fig'&&b.pg===7&&!b.x);
    if(grid){grid.kind='table';grid.x='Household resource use and city scoring criteria';}
  }
  if (s.id===1908) {
    const intro=s.sections[0];
    intro.h='Introduction and present state';
    intro.blocks[0].x += '.';
    intro.blocks[4].t='fig';
    intro.blocks[4].kind='figure';
    intro.blocks[4].x=intro.blocks[4].x.replace(' Preferred State By 2035,','');
    s.sections.splice(1,0,{id:'preferred-state',h:'Preferred State',kind:'preferred',
      blocks:[{t:'p',x:'By 2035:'},...intro.blocks.splice(5)]});
    s.summary=s.summary.replace('rising- ultimately','rising — ultimately').replace('development is presented','development are presented');
    intro.blocks[1].x=intro.blocks[1].x.replace('non- renewable','non-renewable');
    s.sections[2].h='Challenges to Overcome';
  }
  if(s.id===1966){
    const phase=s.sections.find(x=>x.h?.startsWith('Phase Two'));
    const end=phase.blocks.at(-1);
    const split=end.x.indexOf('Another part of Phase Two');
    if(split>0){
      phase.blocks.push({...end,x:end.x.slice(split)});
      end.x=end.x.slice(0,split);
    }
    for(const sec of s.sections) for(const b of sec.blocks) if(b.x) b.x=b.x
      .replace('The following charts makes','The following charts make')
      .replace('Air Purifying towers','Air purifying towers')
      .replace('Variation in sea levels The above','Variation in sea levels. The above')
      .replace('a large scale air purifying plant','a large-scale air purifying plant');
  }
  if(s.id===1915) s.title='The ReGeneration Corps';
  if (s.id===2395) s.credit=s.credit.replace('Gichuru. Barry','Gichuru, Barry');
  // These four bibliographies consist entirely of addresses. Reassemble wrapped paths
  // before splitting URLs, including two consecutive addresses with no whitespace.
  if([1908,1966,1971,1973].includes(s.id)){
    s.refs=s.refs.join('').replace(/\s+/g,'').split(/(?=https?:\/\/)/i).filter(Boolean);
  }
  s.refs=s.refs.flatMap(v=>v.split(/\s+(?=\u2063\d+\u2063)/)).map(v=>clean(v).replace(/^\u2063(\d+)\u2063\s*/, '$1. '));
  s.notes.forEach(n=>{n.x=clean(n.x).replace(/- +(?=[a-z]+-)/g,'-')});
  if (s.summary) s.summary=s.summary.split(/\n\n+/).map(clean).join('\n\n');
  for(const section of s.sections){
    for(const block of section.blocks) if(block.x) block.x=clean(block.x);
  }
  proofread(s);
  // Keep unanchored source material, without inventing an in-text attribution.
  // Numbering is retained for cross-checking the print edition.
  const printed=JSON.stringify([s.summary,s.sections]);
  const extra=[];
  s.notes=s.notes.filter(n=>{
    if(printed.includes(note(n.n))) return true;
    extra.push(n.n+'. '+n.x.replace(/^\.\s*/,''));return false;
  });
  s.refs=[...extra,...s.refs];
  // Editable text is separate from HTML. Structural keys are pinned to a source
  // version so old edits can never be applied to a different paragraph.
  const fields={title:s.title,authors:s.authors.map(x=>x.name+(x.from?' | '+x.from:'')).join('\n'),credit:s.credit||''};
  if(s.subtitle) fields.subtitle=s.subtitle;
  if(s.summary) fields.summary=fieldsText(s.summary);
  s.sections.forEach((sec,i)=>{
    if(sec.h) fields['heading'+i]=fieldsText(sec.h);
    sec.blocks.forEach((b,j)=>{
      if(b.x && b.t!=='fig') fields[b.field='section'+i+'_'+j]=fieldsText(b.x);
    });
  });
  s.notes.forEach(n=>fields['note'+n.n]=fieldsText(n.x));
  s.refs.forEach((x,i)=>fields['reference'+i]=fieldsText(x));
  s.edition={fields,version:createHash('sha256').update(JSON.stringify(fields)).digest('hex')};
  return s;
}
