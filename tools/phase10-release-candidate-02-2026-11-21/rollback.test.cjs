'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,deleteDoc}=require('../../firestore-rules-test/node_modules/firebase/firestore');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
let env,owner,child,foreign;
const stamp=new Date('2026-01-01T12:00:00Z');
const base={childId:'rollback-child',therapyId:'rollback-therapy',psychologistId:'rollback-owner',type:'motor',status:'assigned',title:'Fixture rollback',description:'Conservar',instructions:'Conservar',difficulty:1,configuration:{},createdAt:stamp,updatedAt:stamp};
describe('protected rollback under local Firestore Rules',()=>{
  before(async()=>{
    env=await initializeTestEnvironment({projectId:'demo-calmatea-local',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.join(__dirname,'rollback/firestore.rules'),'utf8')}});
    owner=env.authenticatedContext('rollback-owner').firestore();
    foreign=env.authenticatedContext('rollback-other').firestore();
    child=env.authenticatedContext('rollback-child-user').firestore();
  });
  beforeEach(async()=>{
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context=>{
      const db=context.firestore();
      await Promise.all([
        setDoc(doc(db,'users','rollback-owner'),{role:'psychologist'}),
        setDoc(doc(db,'users','rollback-other'),{role:'psychologist'}),
        setDoc(doc(db,'users','rollback-child-user'),{role:'child',childId:'rollback-child',linkedPsychologistId:'rollback-owner',linkedChildCreatedAt:stamp}),
        setDoc(doc(db,'children','rollback-child'),{psychologistId:'rollback-owner',createdAt:stamp}),
        setDoc(doc(db,'therapies','rollback-therapy'),{psychologistId:'rollback-owner',childId:'rollback-child',status:'active'}),
        setDoc(doc(db,'activities','rollback-activity'),base),
        ...['sessions','activityResults','activeExecutionSessions'].map(name=>setDoc(doc(db,name,'existing-local'),{childId:'rollback-child',psychologistId:'rollback-owner',childUserId:'rollback-child-user'})),
      ]);
    });
  });
  after(async()=>{await env.cleanup();});
  it('retains professional creation and cancellation',async()=>{
    await assertSucceeds(setDoc(doc(owner,'activities','new-local'),{...base,configuration:{version:1,steps:[{id:'step',instruction:'Paso'}]}}));
    await assertSucceeds(updateDoc(doc(owner,'activities','rollback-activity'),{status:'cancelled'}));
    assert.equal((await getDoc(doc(owner,'activities','rollback-activity'))).data().status,'cancelled');
  });
  it('retains configuration-only Motor patch without changing updatedAt',async()=>{
    const ref=doc(owner,'activities','rollback-activity'),before=(await getDoc(ref)).data();
    const configuration={version:1,steps:[{id:'local-hands',instruction:'Abre y cierra suavemente las manos'}]};
    await assertSucceeds(updateDoc(ref,{configuration}));
    assert.deepEqual((await getDoc(ref)).data(),{...before,configuration});
  });
  it('denies activity type changes and physical deletion',async()=>{
    const ref=doc(owner,'activities','rollback-activity');
    await assertFails(updateDoc(ref,{type:'timer'}));
    await assertFails(deleteDoc(ref));
    assert.equal((await getDoc(ref)).data().type,'motor');
  });
  it('preserves ownership and immutable child/therapy references',async()=>{
    const ref=doc(owner,'activities','rollback-activity');
    await assertFails(updateDoc(doc(foreign,'activities','rollback-activity'),{status:'cancelled'}));
    for(const patch of [{psychologistId:'rollback-other'},{childId:'other-child'},{therapyId:'other-therapy'}])await assertFails(updateDoc(ref,patch));
  });
  it('keeps child activity reads but denies clinical reads and activity writes',async()=>{
    await assertSucceeds(getDoc(doc(child,'activities','rollback-activity')));
    await assertFails(getDoc(doc(child,'children','rollback-child')));
    await assertFails(updateDoc(doc(child,'activities','rollback-activity'),{status:'completed'}));
    await assertFails(deleteDoc(doc(child,'activities','rollback-activity')));
  });
  for(const name of ['sessions','activityResults','activeExecutionSessions']){
    it('revokes all client access to '+name+' without deleting stored documents',async()=>{
      for(const db of [owner,child]){
        await assertFails(getDoc(doc(db,name,'existing-local')));
        await assertFails(setDoc(doc(db,name,'new-local'),{childId:'rollback-child'}));
        await assertFails(updateDoc(doc(db,name,'existing-local'),{status:'interrupted'}));
        await assertFails(deleteDoc(doc(db,name,'existing-local')));
      }
      await env.withSecurityRulesDisabled(async context=>{
        assert.equal((await getDoc(doc(context.firestore(),name,'existing-local'))).exists(),true);
      });
    });
  }

  it('never reopens physical deletion of children or therapies',async()=>{
    await assertFails(deleteDoc(doc(owner,'children','rollback-child')));
    await assertFails(deleteDoc(doc(owner,'therapies','rollback-therapy')));
    assert.equal((await getDoc(doc(owner,'children','rollback-child'))).exists(),true);
  });
  it('allows retention by patient archive without losing original identity',async()=>{
    const ref=doc(owner,'children','rollback-child');
    await assertSucceeds(updateDoc(ref,{isArchived:true}));
    assert.equal((await getDoc(ref)).data().isArchived,true);
    assert.equal((await getDoc(ref)).data().createdAt.toMillis(),stamp.getTime());
  });
  it('retains immutable patient generation',async()=>{
    await assertFails(updateDoc(doc(owner,'children','rollback-child'),{createdAt:new Date()}));
  });
  it('does not reopen stale child bindings',async()=>{
    await env.withSecurityRulesDisabled(async ctx=>{
      await updateDoc(doc(ctx.firestore(),'users','rollback-child-user'),{linkedPsychologistId:'rollback-other'});
    });
    await assertFails(getDoc(doc(child,'activities','rollback-activity')));
  });

});
