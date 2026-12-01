'use strict';
const path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
require('./verify-local.cjs').audit();
const root=path.resolve(__dirname,'../..'),testRoot=path.join(root,'firestore-rules-test');
function run(cmd,args,cwd=root){const result=spawnSync(cmd,args,{cwd,env:process.env,stdio:'inherit',shell:process.platform==='win32'&&cmd==='npm'});if(result.error||result.status!==0)process.exit(result.status??1);}
const mocha=path.join(testRoot,'node_modules/mocha/bin/mocha.js');
if(process.argv.includes('--rules-only'))run('npm',['test'],testRoot);
else if(process.argv.includes('--android')){run('npm',['run','seed'],testRoot);run('npm',['run','test:android'],testRoot);}
else{
  run(process.execPath,[mocha,'--timeout','30000',path.join(__dirname,'query-probe.test.cjs')]);
  run(process.execPath,[mocha,'--timeout','30000',path.join(__dirname,'integrity-regressions.test.cjs')]);
  run(process.execPath,[mocha,'--timeout','30000',path.join(__dirname,'rollback.test.cjs')]);
  run('npm',['test'],testRoot);
  run('npm',['run','test:phase10-e2e'],testRoot);
}
console.log('RC02 LOCAL VALIDATION PASSED; no production operations.');
