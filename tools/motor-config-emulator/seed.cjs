'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initializeTestEnvironment } = require('../../firestore-rules-test/node_modules/@firebase/rules-unit-testing');
const { doc, setDoc, Timestamp } = require('../../firestore-rules-test/node_modules/firebase/firestore');
const projectId = 'demo-calmatea-local';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
const rules = fs.readFileSync(path.resolve(__dirname, '../phase10-preflight-2026-11-01/backup/firestore.rules'));
assert.equal(crypto.createHash('sha256').update(rules).digest('hex'), 'd3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e');
async function user(email) {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({email, password:'Local-Motor-Only-2026!', returnSecureToken:true}),
  });
  const result = await response.json();
  assert.equal(response.ok, true, 'Local Auth fixture creation failed');
  assert.equal(typeof result.localId, 'string');
  return result.localId;
}
async function main() {
  const owner = await user('motor-config-owner@calmatea.test');
  const outsider = await user('motor-config-outsider@calmatea.test');
  const env = await initializeTestEnvironment({projectId, firestore:{host:'127.0.0.1',port:8080}});
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      const timestamp = Timestamp.fromDate(new Date('2026-10-01T12:00:00Z'));
      for (const [id, name] of [[owner,'Owner local'],[outsider,'Outsider local']]) {
        await setDoc(doc(db,'users',id), {id,name,email:id===owner?'motor-config-owner@calmatea.test':'motor-config-outsider@calmatea.test',role:'psychologist',createdAt:timestamp});
      }
      await setDoc(doc(db,'children','motor-config-child'), {psychologistId:owner,fullName:'Paciente ficticio local',birthDate:timestamp,supportLevel:1,createdAt:timestamp});
      for (const id of ['motor-config-therapy','motor-config-other-therapy']) {
        await setDoc(doc(db,'therapies',id), {childId:'motor-config-child',psychologistId:owner,type:'occupational',status:'active',startDate:timestamp,createdAt:timestamp,updatedAt:timestamp});
      }
      const base = {childId:'motor-config-child',therapyId:'motor-config-therapy',psychologistId:owner,title:'Motor fixture local',description:'Conservar descripción',instructions:'Conservar instrucciones',difficulty:2,type:'motor',status:'assigned',configuration:{},createdAt:timestamp,updatedAt:timestamp};
      const variants = {
        success:{}, wrongPatient:{childId:'other-local-child'}, wrongTherapy:{therapyId:'motor-config-other-therapy'},
        wrongOwner:{psychologistId:outsider}, wrongType:{type:'timer'}, wrongStatus:{status:'cancelled'},
        configured:{configuration:{version:1,steps:[{id:'existing',instruction:'No sobrescribir'}]}},
        invalidNew:{}, ruleDenied:{psychologistId:outsider},
        race0:{},race1:{},race2:{},
      };
      for (const [suffix, changes] of Object.entries(variants)) {
        await setDoc(doc(db,'activities','motor-config-'+suffix), {...base,...changes});
      }
    });
    console.log('Seeded isolated demo-calmatea-local fixtures; published-rules backup hash verified.');
  } finally { await env.cleanup(); }
}
main().catch(() => { console.error('Local fixture setup failed; no production endpoint is configured.'); process.exitCode=1; });
