const test=require('node:test');
const assert=require('node:assert/strict');
const projectId='demo-editions';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8196')throw Error('Use the disposable editorial emulator.');
const admin=require('firebase-admin');
admin.initializeApp({projectId});
const db=admin.firestore();
const {ARCHIVE_UID}=require('../lib/shared/publications');
const {managePublication}=require('../lib/publications');
const moderation=require('../lib/solution-moderation');
const submit=(uid,action,options={})=>managePublication.run({action,key:'a1908',...options},{auth:uid?{uid,token:{}}:undefined});
test('suggestions, editor permissions, review, version checks and history',async()=>{
  await db.doc('users/med').set({admin:'true'});
  await db.doc('publicCommunitySolutions/_editorial/permissions/reviewers').set({uids:['med']});
  await assert.rejects(submit('','read'),{code:'unauthenticated'});
  await assert.rejects(submit('guest','read'),{code:'permission-denied'});
  await submit('guest','suggest',{text:'Please check note 7'});
  assert.equal((await submit('guest','access')).allowed, false);
  assert.equal((await submit(ARCHIVE_UID,'access')).allowed, false);
  assert.equal((await submit('med','access')).allowed, true);
  for(const action of ['read','inbox','save','approve','reject','previewVersion','resolve']) {
    await assert.rejects(submit(ARCHIVE_UID,action),{code:'permission-denied'});
  }
  const desk=await submit('med','read');
  assert.equal(desk.suggestions.length,1);
  assert.equal((await submit('med','inbox')).length,1);
  assert.equal(desk.reviewer,true);
  const original=desk.current;
  const draft={...original,changes:{title:'Climate Change & Regeneration'}};
  moderation.assessCorrection=async()=>{throw Error('review failed')};
  await assert.rejects(submit('med','save',draft),/review failed/);
  assert.deepEqual((await submit('med','read')).current,original);
  moderation.assessCorrection=async()=> 'TEST-ONLY';
  assert.ok((await submit('med','save',draft)).published);
  await assert.rejects(submit('med','save',draft),{code:'aborted'});
  const saved=await submit('med','read');
  assert.equal(saved.current.revision,1);
  const proposed={...saved.current,changes:{authors:'First Author'}};
  assert.ok((await submit('med','save',proposed)).queued);
  const queue=await submit('med','read');
  assert.equal(queue.current.revision,1);
  const approval={...queue.current,proposalId:queue.pending.id};
  await assert.rejects(submit(ARCHIVE_UID,'approve',approval),{code:'permission-denied'});
  await submit('med','approve',approval);
  const history=await submit('med','previewVersion',{revision:0});
  assert.deepEqual(history.changes,{});
  assert.equal((await submit('med','read')).current.revision,2);
  const url='http://127.0.0.1:8196/v1/projects/'+projectId+'/databases/(default)/documents/publicCommunitySolutions/_editorial/publications/a1908';
  for(const path of ['', '/versions/0','/editionSuggestions/'+desk.suggestions[0].id]){
    assert.equal((await fetch(url+path)).status,403);
    assert.equal((await fetch(url+path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{"fields":{}}'})).status,403);
  }
  await submit('med','resolve',{id:desk.suggestions[0].id});
  assert.equal((await submit('med','read')).suggestions.length,0);
  await db.doc('users/med').update({admin:false});
  assert.equal((await submit('med','access')).allowed, false);
  await assert.rejects(submit('med','read'),{code:'permission-denied'});
});
