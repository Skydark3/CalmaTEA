'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process');
assert.equal(process.env.GCLOUD_PROJECT,'demo-calmatea-local');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
require('./verify-local.cjs').audit();
const root=path.resolve(__dirname,'../..'),tests=path.join(root,'firestore-rules-test');
function run(command,args,cwd=root){
  const result=spawnSync(command,args,{cwd,env:process.env,stdio:'inherit',shell:process.platform==='win32'&&command==='npm'});
  if(result.error||result.status!==0)process.exit(result.status??1);
}
if(process.argv.includes('--android')){
  run('npm',['run','seed'],tests);
  run('npm',['run','test:android'],tests);
}else{
  run(process.execPath,[path.join(tests,'node_modules/mocha/bin/mocha.js'),'--timeout','30000',path.join(__dirname,'rollback.test.cjs')]);
  // rules.test.js restores the unchanged candidate (identical to root rules).
  run('npm',['test'],tests);
  run('npm',['run','test:phase10-e2e'],tests);
}
console.log('FINAL LOCAL VALIDATION PASSED; demo-calmatea-local; no production operations.');
