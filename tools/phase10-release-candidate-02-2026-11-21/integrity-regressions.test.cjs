'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,deleteDoc,updateDoc,collection,query,where,getDocs,runTransaction,serverTimestamp,writeBatch}=require('../../firestore-rules-test/node_modules/firebase/firestore');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
let env,owner,child,foreign,foreignChild;
const date=new Date('2026-01-01T00:00:00Z'), outcomes=[];
const cfg={version:1,steps:[{id:'fixture-step',instruction:'Paso local'}]};
const d=(db,c,id)=>doc(db,c,id), patient=db=>d(db,'children','patient'),therapy=db=>d(db,'therapies','therapy');
const activity=db=>d(db,'activities','activity'),lock=db=>d(db,'activeExecutionSessions','patient');
const scope=db=>doc(db,'children','patient','therapyAccess','therapy');
const scopeData=active=>({childId:'patient',therapyId:'therapy',psychologistId:'owner',isActive:active});
const activityData=()=>({childId:'patient',therapyId:'therapy',psychologistId:'owner',type:'motor',status:'assigned',
  title:'Fixture',description:'',instructions:'',difficulty:1,configuration:cfg,createdAt:date,updatedAt:date});
async function admin(action){return env.withSecurityRulesDisabled(ctx=>action(ctx.firestore()));}
async function start(id='execution'){
  return runTransaction(child,async tx=>{
    const profile=(await tx.get(d(child,'users','child-user'))).data();
    const existing=await tx.get(lock(child));
    if(existing.exists())return existing.data().sessionId;
    const a=(await tx.get(activity(child))).data();
    const identity={activityId:'activity',therapyId:a.therapyId,childId:profile.childId,psychologistId:a.psychologistId,childUserId:'child-user'};
    tx.set(d(child,'sessions',id),{...identity,id,status:'inProgress',startedAt:serverTimestamp()});
    // Lock has no therapyId field; only immutable session identity is stored.
    tx.set(lock(child),{sessionId:id,activityId:'activity',childId:profile.childId,
      psychologistId:a.psychologistId,childUserId:'child-user',startedAt:serverTimestamp()});
    return id;
  });
}
async function close(id='execution',status='completed'){
  return runTransaction(child,async tx=>{
    const ref=d(child,'sessions',id),s=(await tx.get(ref)).data();
    const active=await tx.get(lock(child));
    if(s.status===status)return;
    assert.equal(active.data().sessionId,id);
    tx.update(ref,{status,endedAt:serverTimestamp()});
    if(status==='completed')tx.set(d(child,'activityResults',id),{id,activityId:s.activityId,therapyId:s.therapyId,
      childId:s.childId,psychologistId:s.psychologistId,childUserId:s.childUserId,activityType:'motor',
      completedAt:serverTimestamp(),schemaVersion:1,metrics:{stepsVisited:1}});
    tx.delete(lock(child));
  });
}
async function archive(kind){
  if(kind==='patient')return updateDoc(patient(owner),{isArchived:true,updatedAt:serverTimestamp()});
  const b=writeBatch(owner);b.update(therapy(owner),{status:'paused',updatedAt:serverTimestamp()});
  b.set(scope(owner),scopeData(false));return b.commit();
}
const history=()=>getDocs(query(collection(owner,'sessions'),where('childId','==','patient'),where('psychologistId','==','owner')));
const ticks=value=>BigInt(value.seconds)*1000000000n+BigInt(value.nanoseconds);

describe('RC2 regressions replacing the 15 Stage B reproductions',()=>{
  before(async()=>{
    env=await initializeTestEnvironment({projectId:'demo-calmatea-local',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8')}});
    owner=env.authenticatedContext('owner').firestore();child=env.authenticatedContext('child-user').firestore();
    foreign=env.authenticatedContext('other-owner').firestore();foreignChild=env.authenticatedContext('other-child-user').firestore();
  });
  beforeEach(async()=>{
    await env.clearFirestore();
    await admin(async db=>{await Promise.all([
      setDoc(d(db,'users','owner'),{role:'psychologist'}),setDoc(d(db,'users','other-owner'),{role:'psychologist'}),
      setDoc(d(db,'users','child-user'),{role:'child',childId:'patient',linkedPsychologistId:'owner',linkedChildCreatedAt:date}),
      setDoc(d(db,'users','other-child-user'),{role:'child',childId:'other-patient',linkedPsychologistId:'other-owner',linkedChildCreatedAt:date}),
      setDoc(patient(db),{psychologistId:'owner',fullName:'Fixture',createdAt:date,birthDate:date,supportLevel:'1'}),
      setDoc(d(db,'children','other-patient'),{psychologistId:'other-owner',createdAt:date}),
      setDoc(therapy(db),{psychologistId:'owner',childId:'patient',status:'active',type:'occupational',startDate:date,createdAt:date,updatedAt:date}),
      setDoc(scope(db),scopeData(true)),setDoc(activity(db),activityData()),
    ]);});
  });
  afterEach(function(){outcomes.push({test:this.currentTest.title,state:this.currentTest.state});});
  after(async()=>{fs.writeFileSync(path.join(__dirname,'integrity-results.json'),JSON.stringify({projectId:'demo-calmatea-local',outcomes},null,2)+'\n');await env.cleanup();});

  it('R01 normal completion is unique and releases its matching lock',async()=>{
    await start();assert.equal(await start(), 'execution');await close();await close();
    assert.equal((await history()).size,1);assert.equal((await getDoc(lock(child))).exists(),false);
  });
  it('R02 forbids patient deletion with history and retains the history prerequisite',async()=>{
    await start();await close();await assertFails(deleteDoc(patient(owner)));
    assert.equal((await getDoc(patient(owner))).exists(),true);assert.equal((await history()).size,1);
  });
  it('R03 forbids therapy deletion and retains the ability to cancel activities',async()=>{
    await start();await close();await assertFails(deleteDoc(therapy(owner)));
    await assertSucceeds(updateDoc(activity(owner),{status:'cancelled'}));
    assert.equal((await getDoc(d(owner,'activityResults','execution'))).exists(),true);
  });
  it('R04 archiving a patient during execution allows atomic completion, not new starts',async()=>{
    await start();await archive('patient');await assertFails(deleteDoc(patient(owner)));
    await close();assert.equal((await getDoc(lock(child))).exists(),false);
    await assertFails(start('new'));assert.equal((await history()).size,1);
  });
  it('R05 pausing a therapy during execution allows explicit interruption and retains documents',async()=>{
    await start();await archive('therapy');await close('execution','interrupted');
    assert.equal((await getDoc(lock(child))).exists(),false);await assertFails(start('new'));
    assert.equal((await getDoc(therapy(owner))).exists(),true);
  });
  it('R06 cancellation permits existing completion and denies a new execution',async()=>{
    await start();await updateDoc(activity(owner),{status:'cancelled'});await close();
    await assertFails(start('new'));assert.equal((await history()).size,1);
  });
  for(const [number,name] of [['R07','children'],['R08','therapies']]){
    it(`${number} denies child reads and starts for a preexisting orphan in ${name}`,async()=>{
      await start();await close();
      await admin(db=>deleteDoc(name==='children'?patient(db):therapy(db)));
      await assertFails(getDoc(activity(child)));await assertFails(start('orphan'));
      await assertFails(getDoc(d(child,'activityResults','execution')));
      await admin(async db=>assert.equal((await getDoc(d(db,'sessions','orphan'))).exists(),false));
    });
  }
  for(const [number,kind] of [['R09','patient'],['R10','therapy']]){
    it(`${number} concurrent ${kind} deactivation/start preserves a resolvable, ordered state`,async()=>{
      const [archived,started]=await Promise.allSettled([archive(kind),start()]);
      assert.equal(archived.status,'fulfilled');
      if(started.status==='fulfilled'){
        const s=await getDoc(d(owner,'sessions','execution'));
        const p=await getDoc(kind==='patient'?patient(owner):therapy(owner));
        assert.ok(ticks(s.data().startedAt)<=ticks(p.data().updatedAt));
        await close();assert.equal((await getDoc(lock(child))).exists(),false);
      }else assert.equal(started.reason.code,'permission-denied');
    });
  }
  it('R11 a stale empty-session check cannot cause parent loss during a later archive',async()=>{
    assert.equal((await history()).size,0);await start();await archive('patient');await close();
    assert.equal((await getDoc(patient(owner))).exists(),true);assert.equal((await history()).size,1);
  });
  it('R12 archived records remain isolated and accessible to their authorized child and owner',async()=>{
    await start();await close();await archive('patient');
    for(const db of [foreign,foreignChild]){
      await assertFails(getDoc(d(db,'sessions','execution')));await assertFails(getDoc(d(db,'activityResults','execution')));
    }
    await assertSucceeds(getDoc(d(child,'activityResults','execution')));
    await assertSucceeds(getDoc(d(owner,'activityResults','execution')));
  });
  it('R13 prevents ID reuse and rejects an old child binding after legacy forced replacement',async()=>{
    await archive('patient');
    await assertFails(setDoc(patient(foreign),{psychologistId:'other-owner',createdAt:serverTimestamp(),fullName:'Other',birthDate:date,supportLevel:'1'}));
    await admin(async db=>{
      await setDoc(patient(db),{psychologistId:'other-owner',createdAt:new Date('2026-02-01T00:00:00Z')});
      await setDoc(therapy(db),{childId:'patient',psychologistId:'other-owner',status:'active'});
      await setDoc(activity(db),{...activityData(),psychologistId:'other-owner'});
    });
    await assertFails(getDoc(activity(child)));await assertFails(start());
    await assertFails(getDocs(collection(child,'children','patient','therapyAccess')));
  });
  it('R14 archived results remain immutable, single and historical',async()=>{
    await start();await close();await archive('patient');
    const ref=d(child,'activityResults','execution'),data=(await getDoc(ref)).data();
    await assertFails(setDoc(ref,data));await assertFails(deleteDoc(ref));await close();
    assert.deepEqual((await getDoc(ref)).data(),data);assert.equal((await history()).size,1);
  });
  it('R15 denies foreign destruction, activity type changes and clinical fields in query scopes',async()=>{
    for(const db of [owner,child,foreign,foreignChild]){
      await assertFails(deleteDoc(patient(db)));await assertFails(deleteDoc(therapy(db)));
    }
    await assertFails(deleteDoc(activity(owner)));await assertFails(updateDoc(activity(owner),{type:'timer'}));
    await assertFails(setDoc(scope(owner),{...scopeData(true),notes:'not-allowed'}));
  });
  it('rejects missing, mismatched and same-owner stale identity anchors',async()=>{
    for(const patch of [{linkedPsychologistId:'other-owner'},{linkedChildCreatedAt:new Date('2026-02-01T00:00:00Z')},
      {linkedPsychologistId:null}]){
      await admin(db=>setDoc(d(db,'users','child-user'),{role:'child',childId:'patient',
        linkedPsychologistId:'owner',linkedChildCreatedAt:date,...patch}));
      await assertFails(getDoc(activity(child)));await assertFails(start());
    }
  });
  it('protects patient creation generation against client backdating or mutation',async()=>{
    await assertFails(updateDoc(patient(owner),{createdAt:new Date('2020-01-01T00:00:00Z')}));
    await assertFails(setDoc(d(owner,'children','backdated'),{psychologistId:'owner',fullName:'Fixture',
      birthDate:date,supportLevel:'1',createdAt:date}));
  });
  it('legacy missing archive field remains active but forged scope availability grants nothing',async()=>{
    await assertSucceeds(getDoc(activity(child)));
    await archive('therapy');await assertFails(setDoc(scope(owner),scopeData(true)));
    await assertFails(getDoc(activity(child)));await assertFails(start());
  });
  it('denies a new assigned activity with an empty configuration',async()=>{
    await assertFails(setDoc(d(owner,'activities','empty'),{...activityData(),configuration:{},
      createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  });
  it('the child cannot forge or repair its own trusted identity anchors',async()=>{
    await assertFails(updateDoc(d(child,'users','child-user'),{linkedPsychologistId:'other-owner'}));
    await assertFails(updateDoc(d(child,'users','child-user'),{linkedChildCreatedAt:serverTimestamp()}));
  });
  it('a missing activity denies session, result and lock access without client cleanup',async()=>{
    await start();await admin(db=>deleteDoc(activity(db)));
    await assertFails(getDoc(d(child,'sessions','execution')));
    await assertFails(getDoc(lock(child)));await assertFails(deleteDoc(lock(child)));
    await admin(async db=>assert.equal((await getDoc(lock(db))).exists(),true));
  });
  it('a mismatched therapy owner denies existing session and lock access',async()=>{
    await start();await admin(db=>updateDoc(therapy(db),{psychologistId:'other-owner'}));
    await assertFails(getDoc(d(child,'sessions','execution')));
    await assertFails(getDoc(lock(child)));await assertFails(close());
  });
  it('an inconsistent lock cannot be read, overwritten or deleted by a child',async()=>{
    await start();await admin(db=>updateDoc(lock(db),{activityId:'not-the-session-activity'}));
    await assertFails(getDoc(lock(child)));await assertFails(deleteDoc(lock(child)));
    await assertFails(updateDoc(lock(child),{activityId:'activity'}));
  });
});
