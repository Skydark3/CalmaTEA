'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const frozen=path.join(root,'tools/phase10-preflight-2026-11-01');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const canonical=s=>s.replace(/\/\/[^\n]*/g,'').replace(/\s+/g,' ').trim();
function block(source,declaration){
  const start=source.indexOf(declaration);assert.ok(start>=0);
  let depth=0;const opening=source.indexOf('{',start+declaration.length);
  for(let i=opening;i<source.length;i++){if(source[i]==='{')depth++;if(source[i]==='}'&&--depth===0)return source.slice(start,i+1);}
  throw Error('UNCLOSED_BLOCK');
}
function audit(){
  const oldManifest=JSON.parse(read(path.join(frozen,'manifest.json')));
  assert.equal(sha(path.join(frozen,'manifest.json')),read(path.join(frozen,'manifest.sha256')).trim().split(/\s+/)[0]);
  for(const [relative,wanted] of Object.entries(oldManifest.files))assert.equal(sha(path.join(root,relative)),wanted,'FROZEN_DRIFT '+relative);
  const candidate=read(path.join(__dirname,'candidate/firestore.rules'));
  const rollback=read(path.join(__dirname,'rollback/firestore.rules'));
  const backup=read(path.join(frozen,'backup/firestore.rules'));
  assert.equal(sha(path.join(__dirname,'candidate/firestore.rules')),oldManifest.expectedSha256.rules);
  assert.equal(sha(path.join(__dirname,'candidate/firestore.indexes.json')),oldManifest.expectedSha256.indexes);
  for(const name of ['users/{uid}','psychologists/{uid}','children/{childId}','therapies/{therapyId}']){
    assert.equal(block(rollback,'match /'+name),block(backup,'match /'+name));
  }
  const candidateActivities=block(candidate,'match /activities/{activityId}');
  const rollbackActivities=block(rollback,'match /activities/{activityId}');
  assert.equal(canonical(candidateActivities),canonical(rollbackActivities),'ACTIVITY_GUARDS_NOT_PRESERVED');
  const expected=backup.replace(
    '&& request.resource.data.createdAt == resource.data.createdAt\n                    && relatedTherapyBelongsToPsychologist()',
    '&& request.resource.data.createdAt == resource.data.createdAt\n                    && request.resource.data.type == resource.data.type\n                    && relatedTherapyBelongsToPsychologist()'
  );
  // Exact semantic projection: only these two activity permissions change.
  const projected=rollbackActivities.replace('&& request.resource.data.type == resource.data.type','')
    .replace('allow delete: if false;','allow delete: if isAuthenticatedPsychologist() && isActivityOwner();');
  assert.equal(canonical(projected),canonical(block(backup,'match /activities/{activityId}')));
  assert.equal(canonical(rollback.replace(rollbackActivities,'')),canonical(backup.replace(block(backup,'match /activities/{activityId}'),'')));
  assert.ok(expected!==backup);
  for(const [file,key,value] of [
    ['firebase.rules.json','rules','candidate/firestore.rules'],
    ['firebase.indexes.json','indexes','candidate/firestore.indexes.json'],
    ['firebase.rollback.json','rules','rollback/firestore.rules'],
  ])assert.deepEqual(JSON.parse(read(path.join(__dirname,file))),{firestore:{database:'(default)',[key]:value}});
  const hashes={};
  for(const file of ['candidate/firestore.rules','candidate/firestore.indexes.json','rollback/firestore.rules','firebase.rules.json','firebase.indexes.json','firebase.rollback.json'])hashes[file]=sha(path.join(__dirname,file));
  const manifestPath=path.join(__dirname,'manifest.json');
  if(fs.existsSync(manifestPath)){
    assert.equal(sha(manifestPath),read(path.join(__dirname,'manifest.sha256')).trim().split(/\s+/)[0],'CANDIDATE_MANIFEST_DRIFT');
    const manifest=JSON.parse(read(manifestPath));
    for(const [relative,wanted] of Object.entries(manifest.files))assert.equal(sha(path.join(root,relative)),wanted,'CANDIDATE_DRIFT '+relative);
  }
  return {originalFrozenPackageIntact:true,frozenTrackedFiles:Object.keys(oldManifest.files).length,
    activityProtectionsPreservedOnRollback:true,otherRollbackPermissionsUnchanged:true,hashes};
}
module.exports={audit};
if(require.main===module){try{console.log(JSON.stringify(audit(),null,2));}catch(e){console.error(e.message);process.exitCode=1;}}
