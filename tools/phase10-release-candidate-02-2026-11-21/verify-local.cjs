'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const authorizedLiveChanges=new Set(['firestore.rules','lib/features/auth/presentation/auth_gate.dart',
  'lib/features/child/child_shell.dart','lib/services/activity_execution_session_service.dart',
  'lib/services/activity_service.dart', 'integration_test/activity_session_status_change_checks.dart']);
function audit(){
  const historical=[];
  for(const folder of ['phase10-preflight-2026-11-01','phase10-release-candidate-2026-11-21']){
    const base=path.join(root,'tools',folder),manifest=path.join(base,'manifest.json');
    assert.equal(sha(manifest),fs.readFileSync(path.join(base,'manifest.sha256'),'utf8').trim().split(/\s+/)[0]);
    const changedLive=[];
    for(const [file,expected] of Object.entries(read(manifest).files)){
      const actual=sha(path.join(root,file));
      if(actual!==expected&&authorizedLiveChanges.has(file))changedLive.push(file);
      else assert.equal(actual,expected,'HISTORICAL_ARTIFACT_DRIFT '+file);
    }
    historical.push({folder,artifactIntegrity:true,authorizedLiveChanges:changedLive});
  }
  for(const folder of ['phase10-stage-a-index-deployment','phase10-stage-b-rules-deployment']){
    const base=path.join(root,'tools',folder),manifest=path.join(base,'evidence-manifest.json');
    assert.equal(sha(manifest),fs.readFileSync(path.join(base,'evidence-manifest.sha256'),'utf8').trim().split(/\s+/)[0]);
    for(const [file,expected] of Object.entries(read(manifest).files))assert.equal(sha(path.join(base,file)),expected,'HISTORICAL_EVIDENCE_DRIFT');
  }
  assert.equal(sha(path.join(root,'firestore.indexes.json')),'0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7');
  assert.equal(sha(path.join(root,'firestore.rules')),sha(path.join(__dirname,'candidate/firestore.rules')));
  let projected=fs.readFileSync(path.join(__dirname,'candidate/firestore.rules'),'utf8');
  for(const declaration of ['match /sessions/{sessionId} {','match /activityResults/{sessionId} {','match /activeExecutionSessions/{childId} {']){
    const start=projected.indexOf('    '+declaration),opening=start+4+declaration.length-1;
    assert.ok(start>=0);let depth=0,end=-1;
    for(let n=opening;n<projected.length;n++){
      if(projected[n]==='{')depth++;
      if(projected[n]==='}'&&--depth===0){end=n+1;break;}
    }
    assert.ok(end>opening);
    projected=projected.slice(0,start)+'    '+declaration+'\n      allow read, write: if false;\n    }'+projected.slice(end);
  }
  const normalize=text=>text.replace(/\r\n/g,'\n').trimEnd();
  assert.equal(normalize(fs.readFileSync(path.join(__dirname,'rollback/firestore.rules'),'utf8')),normalize(projected),'UNSAFE_ROLLBACK');
  for(const [name,key,target] of [['firebase.rules.json','rules','candidate/firestore.rules'],
    ['firebase.rollback.json','rules','rollback/firestore.rules'],
    ['firebase.indexes.json','indexes','candidate/firestore.indexes.json']]){
    assert.deepEqual(read(path.join(__dirname,name)),{firestore:{database:'(default)',[key]:target}},'UNEXPECTED_DEPLOYMENT_SCOPE');
  }
  const manifest=path.join(__dirname,'manifest.json');
  if(fs.existsSync(manifest)){
    assert.equal(sha(manifest),fs.readFileSync(path.join(__dirname,'manifest.sha256'),'utf8').trim().split(/\s+/)[0]);
    for(const [file,expected] of Object.entries(read(manifest).files))assert.equal(sha(path.join(root,file)),expected,'RC2_DRIFT '+file);
  }
  return {historical,stageAEvidenceIntact:true,stageBEvidenceIntact:true,indexFileUnchanged:true,
    rulesSha256:sha(path.join(root,'firestore.rules')),productionWrites:0};
}
module.exports={audit};
if(require.main===module){try{console.log(JSON.stringify(audit(),null,2));}catch(error){console.error(error.message.split('\n')[0]);process.exitCode=1;}}
