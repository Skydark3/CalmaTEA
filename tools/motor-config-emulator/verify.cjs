'use strict';
const assert = require('node:assert/strict');
const { initializeTestEnvironment } = require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const { doc, getDoc, collection, getDocs } = require('../../firestore-rules-test/node_modules/firebase/firestore');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
async function main() {
  const env=await initializeTestEnvironment({projectId:'demo-calmatea-local',firestore:{host:'127.0.0.1',port:8080}});
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db=context.firestore();
      const expectedTime=Date.parse('2026-10-01T12:00:00Z');
      const names=['success','wrongPatient','wrongTherapy','wrongOwner','wrongType','wrongStatus','configured','invalidNew','ruleDenied','race0','race1','race2'];
      assert.equal((await getDocs(collection(db,'activities'))).size,names.length);
      for(const name of names) {
        const snapshot=await getDoc(doc(db,'activities','motor-config-'+name));
        assert.equal(snapshot.exists(),true);
        const value=snapshot.data();
        assert.equal(value.updatedAt.toMillis(),expectedTime);
        assert.equal(value.createdAt.toMillis(),expectedTime);
        assert.equal(value.title,'Motor fixture local');
        assert.equal(value.description,'Conservar descripción');
        assert.equal(value.instructions,'Conservar instrucciones');
        assert.equal(value.difficulty,2);
        if(['success','configured','race0','race1','race2'].includes(name)) {
          assert.equal(value.configuration.version,1);
          assert.equal(value.configuration.steps.length,1);
        } else { assert.deepEqual(value.configuration,{}); }
      }
      for(const name of ['sessions','activityResults','activeExecutionSessions']) {
        assert.equal((await getDocs(collection(db,name))).empty,true);
      }
      assert.equal((await getDoc(doc(db,'activities','motor-config-missing'))).exists(),false);
      console.log('MOTOR_EMULATOR server verification: 12 fixtures retained; non-configuration fields/updatedAt unchanged; sessions/results/locks=0.');
    });
  } finally { await env.cleanup(); }
}
main().catch(()=>{console.error('Local post-test verification failed');process.exitCode=1;});
