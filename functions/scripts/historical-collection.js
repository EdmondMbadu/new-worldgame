/** Dry run by default. Changes only the institution's profile and freezes
 * current reviewer membership. Originals and publication states stay untouched.
 * Run after building functions and inspecting the diff with --apply. */
const admin=require('firebase-admin');
const {ARCHIVE_UID, COLLECTION}=require('../lib/shared/publications');
const assert=require('node:assert/strict');
admin.initializeApp({projectId:'new-worldgame'});
const db=admin.firestore();
const account=db.doc('users/'+ARCHIVE_UID);
const root=db.doc('publicCommunitySolutions/_editorial');
const reviewers=root.collection('permissions').doc('reviewers');
const backup=root.collection('backups').doc('historical-collection-v1');
const next={firstName:'Global Solutions Lab',lastName:'· Historical Collection',
  firstNameLower:'global solutions lab',lastNameLower:'· historical collection',
  profileCredential:'Historical reports by Global Solutions Lab teams'};
const pick=(data)=>Object.fromEntries(Object.keys(next).map(k=>[k,data[k]??null]));
async function run(){
  const apply=process.argv.includes('--apply'), rollback=process.argv.includes('--rollback');
  const [admins,roles]=await Promise.all([db.collection('users').where('admin','in',[true,'true']).select().get(),
    db.collection('users').where('role','==','admin').select().get()]);
  const uids=Array.from(new Set([...admins.docs,...roles.docs].map(doc=>doc.id))).sort();
  assert.ok(uids.length&&uids.length<=10);
  await db.runTransaction(async tx=>{
    const [original,allow,saved]=await Promise.all([tx.get(account),tx.get(reviewers),tx.get(backup)]);
    assert.equal(original.get('email').toLowerCase(),'globalsollab@gmail.com');
    const before=pick(original.data());
    if(rollback){
      assert.ok(saved.exists);assert.deepEqual(before,next);
      assert.deepEqual(allow.data(),{uids:saved.get('reviewers')});
      if(apply){
        tx.update(account,Object.fromEntries(Object.entries(saved.get('profile')).map(([k,v])=>[k,v??admin.firestore.FieldValue.delete()])));
        tx.delete(reviewers);
      }
      console.log(apply?'Restored':'Would restore',saved.get('profile'));return;
    }
    if(saved.exists&&allow.exists){assert.deepEqual(before,next);console.log('Already applied');return;}
    assert.equal(before.firstName,'Global Solutions Lab');
    assert.equal(before.lastName,'(2005-2023)');
    assert.equal(allow.exists,false);
    console.log({mode:apply?'apply':'preview',before,next,reviewers:uids.length});
    if(!apply)return;
    if(!saved.exists)tx.create(backup,{profile:before,reviewers:uids,at:Date.now()});
    else assert.deepEqual(saved.get('reviewers'),uids);
    tx.create(reviewers,{uids});
    tx.update(account,next);
  });
  if(apply&&!rollback){
    const result=await account.get();
    assert.equal(result.get('firstName')+' '+result.get('lastName'),COLLECTION);
    console.log('Verified archive profile and backup.');
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.terminate());
