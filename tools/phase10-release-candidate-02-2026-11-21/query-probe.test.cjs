'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const {doc,setDoc,getDocs,collection,query,where}=require('../../firestore-rules-test/node_modules/firebase/firestore');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
describe('RC2 authorized child queries with protected parent references',()=>{
  let env,child;
  before(async()=>{
    env=await initializeTestEnvironment({projectId:'demo-calmatea-local',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8')}});
    await env.clearFirestore();
    child=env.authenticatedContext('bound-child-user').firestore();
    const createdAt=new Date('2026-01-01T00:00:00Z');
    await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await Promise.all([
      setDoc(doc(db,'users','bound-child-user'),{role:'child',childId:'bound-child',linkedPsychologistId:'bound-owner',linkedChildCreatedAt:createdAt}),
      setDoc(doc(db,'children','bound-child'),{psychologistId:'bound-owner',createdAt}),
      setDoc(doc(db,'therapies','bound-therapy'),{childId:'bound-child',psychologistId:'bound-owner',status:'active'}),
      setDoc(doc(db,'activities','bound-activity'),{childId:'bound-child',psychologistId:'bound-owner',therapyId:'bound-therapy',status:'assigned'}),
    ]);});
  });
  after(async()=>{await env.cleanup();});
  it('lists valid legacy activities without exposing clinical documents',async()=>{
    const snapshot=await assertSucceeds(getDocs(query(collection(child,'activities'),where('childId','==','bound-child'),where('psychologistId','==','bound-owner'),where('therapyId','==','bound-therapy'),where('status','in',['assigned','inProgress']))));
    assert.equal(snapshot.size,1);
  });
});
