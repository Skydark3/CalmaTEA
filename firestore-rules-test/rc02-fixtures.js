'use strict';
// Fixtures only. Never called by application code or by negative permission cases.
const assert = require('node:assert/strict');
const {collection, doc, getDocs, setDoc} = require('firebase/firestore');
module.exports = async function prepareRc02Fixtures(env, {missingTherapies = false} = {}) {
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-calmatea-local');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const patients = await getDocs(collection(db, 'children'));
    const byId = new Map();
    for (const patient of patients.docs) {
      const data = patient.data();
      if (!data.createdAt) {
        data.createdAt = new Date('2026-01-01T00:00:00Z');
        await setDoc(patient.ref, {createdAt: data.createdAt}, {merge: true});
      }
      byId.set(patient.id, data);
    }
    const users = await getDocs(collection(db, 'users'));
    for (const user of users.docs) {
      const data = user.data(), patient = byId.get(data.childId);
      if (data.role === 'child' && patient) await setDoc(user.ref, {
        linkedPsychologistId: patient.psychologistId, linkedChildCreatedAt: patient.createdAt,
      }, {merge: true});
    }
    let therapies = await getDocs(collection(db, 'therapies'));
    if (missingTherapies) {
      const known = new Set(therapies.docs.map(item => item.id));
      const activities = await getDocs(collection(db, 'activities'));
      for (const activity of activities.docs) {
        const data = activity.data();
        if (!data.therapyId || known.has(data.therapyId) || !byId.has(data.childId)) continue;
        await setDoc(doc(db, 'therapies', data.therapyId), {childId: data.childId,
          psychologistId: data.psychologistId, status: 'active'});
        known.add(data.therapyId);
      }
      therapies = await getDocs(collection(db, 'therapies'));
    }
    for (const therapy of therapies.docs) {
      const data = therapy.data();
      if (!byId.has(data.childId)) continue;
      if (!data.status) await setDoc(therapy.ref, {status: 'active'}, {merge: true});
      await setDoc(doc(db, 'children', data.childId, 'therapyAccess', therapy.id), {
        childId: data.childId, therapyId: therapy.id, psychologistId: data.psychologistId,
        isActive: (data.status || 'active') === 'active',
      });
    }
  });
};
