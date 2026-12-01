'use strict';
// Diagnostic tests: passing CONFIRMED RISK cases reproduce a blocker, not safety.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {initializeTestEnvironment, assertSucceeds, assertFails} =
  require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const {doc, setDoc, getDoc, deleteDoc, updateDoc, collection, query, where,
  orderBy, getDocs, runTransaction, serverTimestamp} =
  require('../../firestore-rules-test/node_modules/firebase/firestore');
assert.equal(process.env.GCLOUD_PROJECT, 'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const rc = path.resolve(__dirname, '../phase10-release-candidate-2026-11-21');
const rules = fs.readFileSync(path.join(rc, 'candidate/firestore.rules'), 'utf8');
assert.equal(crypto.createHash('sha256').update(rules).digest('hex'),
  '5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f');
const observations = [];
let env, owner, child, outsider, otherChild;
const stamp = new Date('2026-11-01T12:00:00Z');
const ids = {owner: 'local-owner', child: 'local-patient', therapy: 'local-therapy',
  activity: 'local-motor', auth: 'local-child-user'};
const ref = (db, name, id) => doc(db, name, id);
const parent = (db, name) => ref(db, name, name === 'children' ? ids.child : ids.therapy);
const lockRef = db => ref(db, 'activeExecutionSessions', ids.child);
const activityRef = db => ref(db, 'activities', ids.activity);
const history = db => getDocs(query(collection(db, 'sessions'),
  where('psychologistId', '==', ids.owner), where('childId', '==', ids.child),
  orderBy('startedAt', 'desc')));

async function assertParentDeleted(collectionName) {
  // Missing resource.data makes the legacy owner-only GET deny, not return exists=false.
  await assertFails(getDoc(parent(owner, collectionName)));
  const owned = await getDocs(query(collection(owner, collectionName),
    where('psychologistId', '==', ids.owner)));
  assert.equal(owned.size, 0);
  await env.withSecurityRulesDisabled(async context => {
    assert.equal((await getDoc(parent(context.firestore(), collectionName))).exists(), false);
  });
}

async function start(sessionId) {
  return runTransaction(child, async tx => {
    const profile = (await tx.get(ref(child, 'users', ids.auth))).data();
    const lock = await tx.get(lockRef(child));
    assert.equal(profile.childId, ids.child);
    assert.equal(lock.exists(), false);
    const activity = (await tx.get(activityRef(child))).data();
    const data = {id: sessionId, activityId: ids.activity,
      therapyId: activity.therapyId, childId: profile.childId,
      psychologistId: activity.psychologistId, childUserId: ids.auth,
      status: 'inProgress', startedAt: serverTimestamp()};
    tx.set(ref(child, 'sessions', sessionId), data);
    // Exact lock schema, as in the Dart service.
    tx.set(lockRef(child), {sessionId, activityId: data.activityId, childId: ids.child,
      psychologistId: data.psychologistId, childUserId: ids.auth,
      startedAt: serverTimestamp()});
    return sessionId;
  });
}

async function close(sessionId, status = 'completed') {
  return runTransaction(child, async tx => {
    const sessionRef = ref(child, 'sessions', sessionId);
    const session = (await tx.get(sessionRef)).data();
    const lock = await tx.get(lockRef(child));
    if (session.status === status) return;
    assert.equal(session.status, 'inProgress');
    assert.equal(lock.data().sessionId, sessionId);
    tx.update(sessionRef, {status, endedAt: serverTimestamp()});
    if (status === 'completed') tx.set(ref(child, 'activityResults', sessionId), {
      id: sessionId, activityId: session.activityId, therapyId: session.therapyId,
      childId: session.childId, psychologistId: session.psychologistId,
      childUserId: session.childUserId, activityType: 'motor',
      completedAt: serverTimestamp(), metrics: {stepsVisited: 1}, schemaVersion: 1,
    });
    tx.delete(lockRef(child));
  });
}

describe('Stage B parent integrity audit under exact candidate rules', () => {
  before(async () => {
    env = await initializeTestEnvironment({projectId: 'demo-calmatea-local',
      firestore: {host: '127.0.0.1', port: 8080, rules}});
    owner = env.authenticatedContext(ids.owner).firestore();
    child = env.authenticatedContext(ids.auth).firestore();
    outsider = env.authenticatedContext('local-other-owner').firestore();
    otherChild = env.authenticatedContext('local-other-child-user').firestore();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await Promise.all([
        setDoc(ref(db, 'users', ids.owner), {role: 'psychologist'}),
        setDoc(ref(db, 'users', 'local-other-owner'), {role: 'psychologist'}),
        setDoc(ref(db, 'users', ids.auth), {role: 'child', childId: ids.child}),
        setDoc(ref(db, 'users', 'local-other-child-user'), {role: 'child', childId: 'local-other-patient'}),
        setDoc(parent(db, 'children'), {psychologistId: ids.owner, fullName: 'Fixture local',
          birthDate: stamp, supportLevel: '1', createdAt: stamp}),
        setDoc(parent(db, 'therapies'), {childId: ids.child, psychologistId: ids.owner,
          type: 'occupational', status: 'active', startDate: stamp, createdAt: stamp, updatedAt: stamp}),
        setDoc(activityRef(db), {childId: ids.child, therapyId: ids.therapy,
          psychologistId: ids.owner, type: 'motor', status: 'assigned', title: 'Fixture local',
          description: '', difficulty: 1, instructions: '', createdAt: stamp, updatedAt: stamp,
          configuration: {version: 1, steps: [{id: 'local-step', instruction: 'Paso local'}]}}),
      ]);
    });
  });
  after(async () => {
    fs.writeFileSync(path.join(__dirname, 'parent-integrity-observations.json'),
      JSON.stringify({projectId: 'demo-calmatea-local', candidateRulesSha256:
        crypto.createHash('sha256').update(rules).digest('hex'), observations}, null, 2) + '\n');
    await env.cleanup();
  });

  it('baseline: valid atomic completion keeps parent, history, unique result and releases lock', async () => {
    await start('baseline'); await close('baseline'); await close('baseline');
    assert.equal((await history(owner)).size, 1);
    assert.equal((await getDoc(ref(owner, 'activityResults', 'baseline'))).exists(), true);
    assert.equal((await getDoc(lockRef(child))).exists(), false);
    assert.equal((await getDoc(parent(owner, 'children'))).exists(), true);
  });

  it('CONFIRMED RISK: child deletion leaves executions but removes the required history patient', async () => {
    await start('deleted-child'); await close('deleted-child');
    await assertSucceeds(deleteDoc(parent(owner, 'children')));
    await assertParentDeleted('children');
    assert.equal((await getDoc(parent(owner, 'therapies'))).exists(), true);
    assert.equal((await getDoc(activityRef(owner))).exists(), true);
    assert.equal((await history(owner)).size, 1);
    assert.equal((await getDoc(ref(owner, 'activityResults', 'deleted-child'))).exists(), true);
    // The real Dart service performs this same GET before its exists check.
    const dart = fs.readFileSync(path.resolve(__dirname, '../../lib/services/patient_activity_history_service.dart'), 'utf8');
    assert.match(dart, /if \(!childDocument\.exists \|\|/);
    observations.push({risk: 'PATIENT_DELETED_HISTORY_PARENT_MISSING', rawHistoryRetained: true,
      dartHistoryRequiresExistingPatient: true, missingParentGetPermissionDenied: true});
  });

  it('CONFIRMED RISK: therapy deletion orphans activity/results and prevents cancellation', async () => {
    await start('deleted-therapy'); await close('deleted-therapy');
    await assertSucceeds(deleteDoc(parent(owner, 'therapies')));
    await assertParentDeleted('therapies');
    assert.equal((await getDoc(activityRef(owner))).exists(), true);
    assert.equal((await getDoc(ref(owner, 'activityResults', 'deleted-therapy'))).exists(), true);
    await assertFails(updateDoc(activityRef(owner), {status: 'cancelled'}));
    observations.push({risk: 'THERAPY_DELETED_CANNOT_CANCEL_RETAINED_ACTIVITY', dependentDocumentsRetained: true});
  });

  it('CONFIRMED RISK: deleting an active patient leaves its lock until child completes', async () => {
    await start('active-child'); await deleteDoc(parent(owner, 'children'));
    assert.equal((await getDoc(lockRef(child))).data().sessionId, 'active-child');
    assert.equal((await getDoc(ref(child, 'sessions', 'active-child'))).data().status, 'inProgress');
    await close('active-child');
    assert.equal((await getDoc(lockRef(child))).exists(), false);
    assert.equal((await getDoc(ref(owner, 'activityResults', 'active-child'))).exists(), true);
    observations.push({risk: 'ACTIVE_PATIENT_DELETION_ALLOWED', lockNotAutomaticallyClosed: true,
      legitimateCompletionStillAllowed: true});
  });

  it('CONFIRMED RISK: deleting an active therapy leaves its lock until child interrupts', async () => {
    await start('active-therapy'); await deleteDoc(parent(owner, 'therapies'));
    assert.equal((await getDoc(lockRef(child))).data().sessionId, 'active-therapy');
    await close('active-therapy', 'interrupted');
    assert.equal((await getDoc(lockRef(child))).exists(), false);
    assert.equal((await getDoc(ref(child, 'sessions', 'active-therapy'))).data().status, 'interrupted');
  });

  it('cancellation keeps history, allows closing existing session and denies a new execution', async () => {
    await start('cancelled-activity');
    await assertSucceeds(updateDoc(activityRef(owner), {status: 'cancelled'}));
    await close('cancelled-activity');
    assert.equal((await history(owner)).size, 1);
    assert.equal((await getDoc(parent(owner, 'children'))).exists(), true);
    assert.equal((await getDoc(ref(child, 'activityResults', 'cancelled-activity'))).exists(), true);
    await assertFails(start('new-cancelled-session'));
    assert.equal((await getDoc(lockRef(child))).exists(), false);
  });

  for (const collectionName of ['children', 'therapies']) {
    it(`CONFIRMED RISK: new execution still authorized after deleting ${collectionName}`, async () => {
      await deleteDoc(parent(owner, collectionName));
      assert.equal((await getDoc(activityRef(child))).data().status, 'assigned');
      await assertSucceeds(start('orphan-start'));
      await close('orphan-start', 'interrupted');
      observations.push({risk: 'EXECUTION_AFTER_PARENT_DELETION', deletedCollection: collectionName,
        assignedActivityStillReadable: true, newSessionAllowed: true});
    });
    it(`CONFIRMED RISK: concurrent deletion of ${collectionName} and execution both commit`, async () => {
      await Promise.all([deleteDoc(parent(owner, collectionName)), start('concurrent')]);
      await assertParentDeleted(collectionName);
      assert.equal((await getDoc(lockRef(child))).data().sessionId, 'concurrent');
      await close('concurrent');
      observations.push({risk: 'CONCURRENT_PARENT_DELETE_AND_START', deletedCollection: collectionName,
        bothCommitted: true});
    });
  }

  it('CONFIRMED RISK: checking for zero sessions before deletion does not prevent a race', async () => {
    assert.equal((await history(owner)).size, 0);
    await start('after-empty-check');
    await assertSucceeds(deleteDoc(parent(owner, 'children')));
    assert.equal((await getDoc(lockRef(child))).data().sessionId, 'after-empty-check');
    await close('after-empty-check', 'interrupted');
  });

  it('orphan ownership remains isolated from another psychologist and child', async () => {
    await start('isolated'); await close('isolated');
    await deleteDoc(parent(owner, 'children')); await deleteDoc(parent(owner, 'therapies'));
    for (const db of [outsider, otherChild]) {
      await assertFails(getDoc(ref(db, 'sessions', 'isolated')));
      await assertFails(getDoc(ref(db, 'activityResults', 'isolated')));
      await assertFails(getDoc(activityRef(db)));
    }
    await assertSucceeds(getDoc(ref(child, 'activityResults', 'isolated')));
    await assertSucceeds(getDoc(ref(owner, 'activityResults', 'isolated')));
    observations.push({crossPatientReadLeakWithoutIdReuseObserved: false,
      legitimateRawResultAccessRetained: true});
  });

  it('CONFIRMED PRIVACY RISK: explicitly reusing a deleted patient ID preserves the old child link', async () => {
    await start('old-patient'); await close('old-patient');
    await deleteDoc(parent(owner, 'children'));
    const newOwnerId = 'local-other-owner';
    await assertSucceeds(setDoc(parent(outsider, 'children'), {psychologistId: newOwnerId,
      fullName: 'Different local fixture', birthDate: stamp, supportLevel: '1', createdAt: stamp}));
    await assertSucceeds(setDoc(ref(outsider, 'therapies', 'reused-therapy'), {
      childId: ids.child, psychologistId: newOwnerId, type: 'occupational', status: 'active',
      startDate: stamp, createdAt: stamp, updatedAt: stamp}));
    const newActivity = ref(outsider, 'activities', 'reused-activity');
    await assertSucceeds(setDoc(newActivity, {childId: ids.child, therapyId: 'reused-therapy',
      psychologistId: newOwnerId, type: 'motor', status: 'assigned', title: 'Different local fixture',
      description: '', difficulty: 1, instructions: '', createdAt: stamp, updatedAt: stamp,
      configuration: {version: 1, steps: [{id: 'different-local-step', instruction: 'Paso local'}]}}));
    assert.equal((await getDoc(ref(child, 'activities', 'reused-activity'))).data().psychologistId, newOwnerId);
    const visible = await getDocs(query(collection(child, 'activities'),
      where('childId', '==', ids.child), where('status', 'in', ['assigned', 'inProgress'])));
    assert.ok(visible.docs.some(document => document.id === 'reused-activity'));
    observations.push({risk: 'EXPLICIT_DELETED_PATIENT_ID_REUSE', oldChildLinkUnchanged: true,
      oldChildCanReadNewOwnerActivityAfterIdReuse: true,
      requiresExplicitIdReuseNotRandomAutoIdCollision: true});
  });

  it('completed orphan result remains immutable and cannot be duplicated', async () => {
    await start('unique'); await close('unique');
    await deleteDoc(parent(owner, 'children'));
    const resultRef = ref(child, 'activityResults', 'unique');
    const data = (await getDoc(resultRef)).data();
    await assertFails(setDoc(resultRef, data));
    await assertFails(deleteDoc(resultRef));
    await close('unique');
    assert.deepEqual((await getDoc(resultRef)).data(), data);
    assert.equal((await history(owner)).size, 1);
  });

  it('candidate denies foreign parent deletion, activity type mutation and physical activity deletion', async () => {
    for (const db of [outsider, child, otherChild]) {
      await assertFails(deleteDoc(parent(db, 'children')));
      await assertFails(deleteDoc(parent(db, 'therapies')));
    }
    await assertFails(updateDoc(activityRef(owner), {type: 'timer'}));
    await assertFails(deleteDoc(activityRef(owner)));
  });
});
