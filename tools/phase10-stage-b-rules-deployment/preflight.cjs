'use strict';
// Read-only metadata audit. No deploy, POST, document API or token serialization.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {GoogleAuth} = require('../../functions/node_modules/google-auth-library');
const root = path.resolve(__dirname, '../..');
const rc = path.join(root, 'tools/phase10-release-candidate-2026-11-21');
const frozen = path.join(root, 'tools/phase10-preflight-2026-11-01');
const stageA = path.join(root, 'tools/phase10-stage-a-index-deployment');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const save = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n');

async function main() {
  const mode = process.argv[2];
  assert.ok(['--before', '--after-audit'].includes(mode));
  const original = require(path.join(frozen, 'verify-local.cjs')).audit();
  const revised = require(path.join(rc, 'verify-local.cjs')).audit();
  assert.equal(sha(path.join(stageA, 'evidence-manifest.json')),
    fs.readFileSync(path.join(stageA, 'evidence-manifest.sha256'), 'utf8').trim().split(/\s+/)[0]);
  const prior = read(path.join(stageA, 'evidence-manifest.json'));
  for (const [file, hash] of Object.entries(prior.files)) assert.equal(sha(path.join(stageA, file)), hash);
  assert.deepEqual(read(path.join(rc, 'firebase.rules.json')),
    {firestore: {database: '(default)', rules: 'candidate/firestore.rules'}});
  const checked = spawnSync(process.execPath, [path.join(rc, 'read-published.cjs'), '--ready'],
    {cwd: root, encoding: 'utf8', timeout: 120000});
  assert.equal(checked.status, 0, 'READONLY_READY_VERIFIER_FAILED');
  const metadata = JSON.parse(checked.stdout);
  const projectId = 'calmatea-4c781', databaseId = '(default)';
  const indexName = `projects/${projectId}/databases/${databaseId}/collectionGroups/sessions/indexes/CICAgOjXh4EK`;
  const client = await new GoogleAuth({scopes: ['https://www.googleapis.com/auth/cloud-platform']}).getClient();
  const index = (await client.request({method: 'GET',
    url: `https://firestore.googleapis.com/v1/${indexName}`, retry: false,
    retryConfig: {retry: 0}, timeout: 45000})).data;
  assert.equal(index.name, indexName);
  assert.equal(index.state, 'READY');
  const normalized = {collectionGroup: 'sessions', queryScope: index.queryScope,
    fields: index.fields.filter(field => field.fieldPath !== '__name__')};
  assert.deepEqual(normalized, read(path.join(rc, 'candidate/firestore.indexes.json')).indexes[0]);
  assert.deepEqual(metadata.indexes, [{...normalized, state: 'READY'}]);
  const evidence = {checkedAtUtc: new Date().toISOString(), mode,
    projectId, databaseId, preflight: 'PASS', metadata, index,
    originalPackageIntact: true, revisedPackageIntact: true, stageAEvidenceIntact: true,
    originalManifestSha256: sha(path.join(frozen, 'manifest.json')),
    revisedManifestSha256: sha(path.join(rc, 'manifest.json')),
    originalTrackedFiles: Object.keys(original.files).length,
    candidateHashes: revised.hashes, configurationHasNoHooksOrOtherServices: true,
    productionWrites: 0, productionDocumentReads: 0};
  save(mode === '--before' ? 'preflight-before.json' : 'preflight-after-audit.json', evidence);
  console.log(JSON.stringify(evidence, null, 2));
}
main().catch(error => {
  // Never emit the raw GoogleAuth/Gaxios error, request or response headers.
  console.error(JSON.stringify({preflight: 'FAILED', code: error.code ||
    error.response?.data?.error?.status || 'PREFLIGHT_FAILED', httpStatus: error.response?.status || null,
    check: error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : undefined,
    productionWrites: 0}));
  process.exitCode = 1;
});
