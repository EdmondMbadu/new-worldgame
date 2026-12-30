const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {gunzipSync}=require('node:zlib');
const {reportIndex,normalize,searchSections,matchedAuthor,archiveIds,updateReport}=require('../lib/shared/publications');
const {verifyEdits,searchable}=require('../lib/publications');
const {buildSolutionModerationContentHash}=require('../lib/solution-moderation-core');
const {rows,text}=require('../../solutions/dist/catalog.json');
const paths=require('../../solutions/data/published-paths.json');
const edition=JSON.parse(gunzipSync(readFileSync(__dirname+'/../data/editions.json.gz')));
const bodies=require('../../solutions/dist/'+text.split('/').slice(-2).join('/'));
const indexed=rows.map(row=>reportIndex({...row,body:searchSections(bodies[row.i]).flat().join(' ')}));
test('the archive has complete authorship, stable addresses, safe citation links and editable text',()=>{
  assert.ok(rows.length>=83);
  for(const [i,s] of Object.entries(paths))assert.equal(rows.find(r=>String(r.i)===i).s,s);
  for(const r of rows){
    const html=readFileSync(__dirname+'/../../solutions/dist/'+r.s+'/index.html','utf8');
    assert.ok(r.names.length); assert.ok(html.includes('data-version="'+r.version+'"'));
    assert.equal(r.version,edition['a'+r.i].version);
    assert.ok(!html.includes('MsoNormal'));
    assert.ok(!html.includes('Manage publication'));
    assert.ok(!html.includes('?edit=1'));
    assert.ok(html.includes('Suggest a correction'));
    for (const path of [r.image,r.thumbnail]) {
      assert.ok(path.startsWith('/solutions/s-'));
      assert.ok(readFileSync(__dirname+'/../../solutions/dist/'+path.slice('/solutions/'.length)).length > 0);
    }
    for(const [,url] of html.matchAll(/<a class="url" href="([^"]+)"/g)){
      assert.ok(!/https?:\/\/.*https?:\/\//i.test(url),url);
      assert.ok(new URL(url).hostname);
    }
    for(const [,target] of html.matchAll(/href="#((?:note|ref)-[\d-]+)"/g)) assert.ok(html.includes('id="'+target+'"'),r.s+' '+target);
    for(const name of r.names)assert.ok(html.includes('/report-author?name='+encodeURIComponent(name)),name);
  }
  assert.equal(Object.keys(edition.a1908.fields).filter(x=>x.startsWith('reference')).length,6);
  assert.equal(Object.keys(edition.a1966.fields).filter(x=>x.startsWith('reference')).length,8);
  assert.equal(Object.keys(edition.a2480.fields).filter(x=>/^(note|reference)/.test(x)).length,24);
  assert.equal((readFileSync(__dirname+'/../../solutions/dist/electrifying-africa-clinics/index.html','utf8').match(/<table>/g)||[]).length,3);
});
test('name, partial name, reversed name and typo all find the three authored reports',()=>{
  for(const q of ['Gurinder Singh','SINGH GURINDER','Gurind','Gurindar Singh']){
    const hits=indexed.filter(r=>r.score(normalize(q))>0);
    assert.deepEqual(hits.map(h=>h.row.i).sort(),[1908,1966,2479]);
    for(const hit of hits)assert.equal(matchedAuthor(hit.row,q),'Gurinder Singh');
  }
  for(const item of indexed) for(const name of item.row.names)assert.ok(item.score(normalize(name))>=1000);
  assert.ok(indexed.find(r=>r.row.i===1966).score('purifying'));
  assert.equal(archiveIds['XeYbNnl1ZRXbLGoJQ5Fe'],1966);
});
test('only approved, finished, current, moderated, publicly readable community reports appear',()=>{
  const base={title:'Public',finished:'true',statusForPublication:'approved',feedEligible:true,isPrivate:false};
  const hash=buildSolutionModerationContentHash(base);
  base.moderation={status:'approved',approvedContentHash:hash,contentHash:hash};
  assert.ok(searchable('community',base));
  for(const change of [{isPrivate:true},{communityVisibility:'private'},{finished:'false'},{statusForPublication:'pending'},{feedEligible:false},{moderation:{}},{title:'changed'}])
    assert.ok(!searchable('community',{...base,...change}));
  assert.ok(!searchable('oYdocdZHLAbAcRd03YVI',base));
});
test('editor cannot modify HTML, note identifiers or ownership',()=>{
  const base={title:'Test',summary:'A [[1]]',authors:'Me'};
  assert.deepEqual(verifyEdits(base,{summary:'B [[1]]'}),{summary:'B [[1]]'});
  for(const changes of [{owner:'new'},{summary:'no notes'},{title:'<img>'},{authors:'test@example.test'}])assert.throws(()=>verifyEdits(base,changes));
});

test('both climate reports retain their bylines, distinct sections and corrected wording', () => {
  const turbines = edition.a1966.fields;
  assert.equal(turbines.authors.split('\n').length, 3);
  assert.match(turbines.heading6, /^Phase Two/);
  assert.equal(Object.keys(turbines).filter(k => k.startsWith('section6_')).length, 9);
  assert.match(turbines.section6_6, /air quality needs improvement/);
  assert.match(turbines.section6_4, /tower of this scale/);
  const regeneration = edition.a1908.fields;
  assert.equal(regeneration.heading1, 'Preferred State');
  assert.match(regeneration.section1_5, /Carbon emissions/);
  assert.match(regeneration.summary, /sector plays/);
  for (const id of [1966, 1908]) {
    const row = rows.find(r => r.i === id);
    assert.ok(row.summary && !row.summary.includes('Gurinder Singh'));
    assert.ok(row.names.includes('Gurinder Singh'));
  }
});

test('approved corrections are searchable and stay pinned to their source paragraph', () => {
  const row = rows.find(r => r.i === 1966);
  const changes = {authors:'Published Name | India', section6_6:'Replacement passage'};
  const next = updateReport(row, {revision:1, version:row.version, changes});
  assert.equal(matchedAuthor(next, 'published name'), 'Published Name');
  assert.equal(matchedAuthor(next, 'Gurinder Singh'), undefined);
  const body = searchSections(bodies[row.i], changes).flat().join(' ');
  assert.ok(body.includes('Replacement passage'));
  assert.ok(!body.includes('where air quality needs improvement'));
  assert.equal(updateReport(row, {revision:1, version:'expired', changes}), row);
});
