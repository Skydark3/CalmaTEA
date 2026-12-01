'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
const root=path.resolve(__dirname,'../..');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
assert.equal(hash('tools/phase10-preflight-2026-11-01/candidate/firestore.rules'),'5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f');
assert.equal(hash('firestore.rules'),hash('tools/phase10-preflight-2026-11-01/candidate/firestore.rules'));
assert.equal(hash('firestore.indexes.json'),hash('tools/phase10-preflight-2026-11-01/candidate/firestore.indexes.json'));
function run(script){
  const result=spawnSync('npm',['run',script],{cwd:path.join(root,'firestore-rules-test'),stdio:'inherit',env:process.env,shell:process.platform==='win32'});
  if(result.error||result.status!==0)process.exit(result.status??1);
}
run('test');
for(const script of ['test:active-session-e2e','test:professional-history-e2e','test:execution-metrics-e2e','test:phase10-integral-e2e']){
  run('seed');
  run(script);
}
console.log('PREFLIGHT FOCUSED EMULATOR: Rules plus 4 E2E suites passed; demo-calmatea-local only.');
