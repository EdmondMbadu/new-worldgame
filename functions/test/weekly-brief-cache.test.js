const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('research pipeline reuses fresh structured cache, revalidates stale pages, honors exclusions, and retains immutable snapshots', async () => {
  const docs = new Map(); let searches=0, reviews=0, fetches=0; let providerDown=false;
  const firestore = () => ({ doc: path => ref(path), collection: path => ({doc:id => ref(`${path}/${id}`)}) });
  firestore.FieldValue = {serverTimestamp:()=> 'server-time'};
  const ref = path => ({ get:async()=>({data:()=>docs.get(path)}), set:async value=>docs.set(path, structuredClone(value)), update:async value=>docs.set(path,{...docs.get(path),...structuredClone(value)}) });
  const evidence='This research studies affordable water treatment and practical implementation in rural communities.';
  const rolling='Applications are accepted on a rolling basis.';
  const eligibility='Registered nonprofit organizations may apply to this water treatment program.';
  class FakeAI {
    getGenerativeModel(params) {
      assert.equal(params.generationConfig.thinkingConfig.thinkingBudget, 0);
      if (params.tools) {
        assert.deepEqual(params.tools, [{ googleSearch: {} }]);
        assert.ok(params.generationConfig.maxOutputTokens >= 1000);
      }
      return { generateContent: async prompt => {
        if(providerDown) throw new Error('Provider unavailable');
        if(params.tools) {
          searches++; const kind=prompt.includes('official funding')?'funding':'news';
          return {response:{candidates:[{groundingMetadata:{groundingChunks:[0,1,2].map(i=>({web:{uri:`https://${kind}${i}.org/program`,title:`${kind} ${i}`}}))}}]}};
        }
        reviews++; const url=prompt.match(/Final URL: (https:\/\/[^ ]+)/)[1].replace(/\.$/,'');
        const news=prompt.includes('Category: news'); const date=new Date().toISOString().slice(0,10);
        return {response:{text:()=>JSON.stringify({accept:true,pageMatches:true,authoritative:true,title:url,publisher:'Institute',relevance:'Useful water treatment evidence',evidence,
          date:news?date:'',dateEvidence:news?date:'',eligibility:news?'':eligibility,eligibilityEvidence:news?'':eligibility,deadline:news?'':'Rolling',deadlineEvidence:news?'':rolling,score:90})}};
      }};
    }
  }
  const original=Module._load;
  Module._load=function(id,parent,isMain){if(id==='firebase-admin')return {firestore};if(id==='@google/generative-ai')return {GoogleGenerativeAI:FakeAI};return original.call(this,id,parent,isMain);};
  const sourceModule=require('../lib/brief-sources'); const oldFetch=sourceModule.fetchSourcePage;
  sourceModule.fetchSourcePage=async url=>{fetches++;return {url,status:200,title:'Water treatment',text:`${evidence} ${eligibility} ${rolling} Published on ${new Date().toISOString().slice(0,10)}. This is the publication date of the water treatment study.`};};
  const {prepareBriefContent}=require('../lib/brief-research'); Module._load=original;
  try {
    const first=await prepareBriefContent('test','solution','water');
    assert.equal(first.validNewsCount,3); assert.equal(first.validFundersCount,3); assert.equal(fetches,6);
    assert.equal(reviews,6); assert.ok(first.quality.snapshotId);
    assert.equal(first.usage.groundedCalls, 2);
    assert.equal(first.usage.estimatedUsd, 0.07);
    const immutable=structuredClone(docs.get(`ai_insights_content_snapshots/${first.quality.snapshotId}`));
    const second=await prepareBriefContent('test','solution','water');
    assert.equal(second.quality.snapshotId,first.quality.snapshotId); assert.equal(fetches,6); assert.equal(searches,2);
    assert.equal(second.usage.calls, 0);
    // Three verified funding links, but none fits the project. Only funding
    // should be retried. A second click must reuse both the result and the cooldown.
    const missingFunding=(_sources, kind)=>kind==='funding';
    const refill=await prepareBriefContent('test','solution','water',false,missingFunding);
    assert.equal(refill.usage.groundedCalls,1);
    assert.equal(refill.validNewsCount,3);
    assert.equal(refill.validFundersCount,3);
    const retry=await prepareBriefContent('test','solution','water',false,missingFunding);
    assert.equal(retry.usage.calls,0);
    assert.equal(retry.quality.snapshotId,refill.quality.snapshotId);
    const cachePath=`ai_insights_content_cache/${first.quality.cacheId}`;
    // A legacy cache may contain a date without any quote on subject matter.
    const legacy=docs.get(cachePath);
    legacy.refilledAt=0;
    delete legacy.sources.find(s=>s.kind==='funding').topicEvidence;
    const repaired=await prepareBriefContent('test','solution','water',false,
      (items,kind)=>kind==='funding' && items.some(s=>s.kind===kind && s.topicEvidence===undefined));
    assert.equal(repaired.usage.calls,1);
    assert.equal(repaired.usage.groundedCalls,0);
    assert.equal(repaired.validNewsCount,3);
    assert.equal(repaired.validFundersCount,3);
    docs.get(cachePath).checkedAt=Date.now()-31*24*60*60*1000;
    await prepareBriefContent('test','solution','water'); assert.equal(fetches,13); assert.equal(searches,3);
    assert.deepEqual(docs.get(`ai_insights_content_snapshots/${first.quality.snapshotId}`),immutable);
    // An old rejection must be re-reviewed even inside the retry cooldown.
    const confused=docs.get(cachePath);
    delete confused.reviewVersion;
    confused.refilledAt=Date.now();
    for (const item of confused.sources.filter(item=>item.kind==='news')) {
      item.status='rejected'; item.reason='No open application call'; item.score=20;
    }
    const checked=await prepareBriefContent('test','solution','water',false,
      (items,kind)=>!items.some(item=>item.kind===kind && item.status==='verified'));
    assert.equal(checked.usage.calls,3);
    assert.equal(checked.usage.groundedCalls,0);
    assert.equal(checked.validNewsCount,3);
    assert.equal(checked.validFundersCount,3);
    docs.set('solutions/solution/weeklyBrief/settings',{excludedUrls:['https://news0.org/program']});
    const excluded=await prepareBriefContent('test','solution','water'); assert.equal(excluded.validNewsCount,2);
    assert.ok(!excluded.newsHtml.includes('https://news0.org/program'));
    providerDown=true;
    const fallback=await prepareBriefContent('test','solution','water',true);
    assert.equal(fallback.validNewsCount,2);
    assert.equal(fallback.validFundersCount,3);
    const failed=await prepareBriefContent('test','solution','new context');
    assert.equal(failed.validNewsCount,0); assert.equal(failed.validFundersCount,0); assert.ok(failed.newsHtml.includes('No verified'));
  } finally {Module._load=original; sourceModule.fetchSourcePage=oldFetch;}
});
